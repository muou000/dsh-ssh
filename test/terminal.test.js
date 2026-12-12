import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import { bindWorkspace } from '../lib/binding.js'
import { registerSshTerminal, SshTerminalSession } from '../lib/terminal.js'
import { fixture } from '../support/host.js'

function processStub() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
  })
  child.stdin.once('finish', () => child.emit('close', 0))
  return child
}

test('process and stream errors produce bounded diagnostics instead of uncaught exceptions', async () => {
  const child = processStub()
  const session = new SshTerminalSession(child)
  session.start()
  child.stdin.emit('error', new Error('broken\npipe'))
  child.stdout.emit('error', new Error('closed'))
  child.emit('error', new Error('spawn ssh ENOENT'))
  child.emit('close', -1)
  assert.equal(session.snapshot().status, 'failed')
  assert.equal(session.snapshot().output, '[ssh] broken pipe\n[ssh] closed\n[ssh] spawn ssh ENOENT\n')
  await session.close()
})

test('terminal decodes streams independently and trims oversized chunks on a UTF-8 boundary', () => {
  const child = processStub()
  const session = new SshTerminalSession(child)
  session.start()
  const chunk = Buffer.from('界')
  child.stdout.write(chunk.subarray(0, 1))
  child.stderr.write('!')
  child.stdout.write(chunk.subarray(1))
  const before = session.snapshot()
  assert.equal(before.output, '!界')
  child.stdout.write('界'.repeat(100000))
  const result = session.snapshot(before.cursor)
  assert.equal(result.truncated, true)
  assert.equal(result.output, '界'.repeat(Math.floor(256 * 1024 / 3)))
  assert.equal(session.snapshot(result.cursor).truncated, false)
  child.stdout.write('done')
  assert.equal(session.snapshot(result.cursor).output, 'done')
  child.emit('close', 255)
  assert.equal(session.snapshot().status, 'failed')
})

test('open checks the displayed binding and validates input cursor before writing', async t => {
  const { ctx, call, project } = await fixture(t)
  const row = await project('app')
  const expected = await bindWorkspace(row.path, { host: 'site', mode: 'remote', remoteRoot: '/app' })
  const child = processStub()
  registerSshTerminal(ctx, { spawnProcess: () => child })
  const stale = await call('terminal/open', { id: row.id, expected: { ...expected, host: 'old' } })
  assert.equal(stale.status, 409)
  assert.equal(child.stdin.read(), null)
  const { data: { sessionId } } = await call('terminal/open', { id: row.id, expected })
  assert.match(child.stdin.read().toString(), /cd -- '\/app'/)
  assert.equal((await call('terminal/input', { sessionId, data: 'abc', after: -1 })).status, 400)
  assert.equal(child.stdin.read(), null)
  assert.equal((await call('terminal/close', { sessionId })).status, 200)
  assert.equal((await call('terminal/close', { sessionId })).status, 200)
})

test('aborting a pending open closes the child rather than orphaning it', async t => {
  const { ctx, call, project } = await fixture(t)
  const row = await project('app')
  await bindWorkspace(row.path, { host: 'site', mode: 'remote', remoteRoot: '/' })
  const controller = new AbortController()
  const child = processStub()
  registerSshTerminal(ctx, { spawnProcess() { controller.abort(); return child } })
  const response = await call('terminal/open', { id: row.id }, controller.signal)
  assert.equal(response.status, 499)
  assert.equal(child.stdin.writableEnded, true)
})
