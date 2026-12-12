import assert from 'node:assert/strict'
import test from 'node:test'
import { createSshClient } from '../client/ssh.js'

const { createTerminalModel } = createSshClient(() => ({}))
const row = { id: 'project', binding: { host: 'site', remoteRoot: '/app' } }
const catalog = async () => ({ workspaces: [row] })
const opened = { sessionId: 'term', cursor: 0, status: 'running' }

test('automatic open requires a successful catalog lookup and pins the chosen target', async t => {
  let load = async () => { throw new Error('offline') }
  const calls = []
  const model = createTerminalModel(() => load(), async (action, body) => {
    calls.push([action, body])
    return opened
  }, row.id)
  t.after(model.stop)
  await model.load()
  assert.equal(model.snapshot().notice.key, 'terminalOffline')
  await model.open()
  load = async () => ({ workspaces: [] })
  await model.load()
  await model.open()
  assert.equal(calls.length, 0)
  load = catalog
  await model.load()
  await model.open()
  assert.deepEqual(calls, [['open', { id: row.id, expected: row.binding }]])
  for (const workspaces of [[{ ...row, binding: { host: 'other' } }], []]) {
    load = async () => ({ workspaces })
    await model.load()
    assert.equal(model.snapshot().connected.host, 'site')
  }
  await model.close()
  model.stop()
  assert.equal(calls.length, 2)
})

test('a late open is closed once without restarting the terminal after unmount', async () => {
  const pending = Promise.withResolvers()
  const calls = []
  const model = createTerminalModel(catalog, async action => {
    calls.push(action)
    if (action === 'open') return pending.promise
  }, row.id)
  await model.load()
  const opening = model.open()
  model.stop()
  pending.resolve(opened)
  await opening
  assert.equal(model.snapshot().session, null)
  assert.deepEqual(calls, ['open', 'close'])
})

test('concurrent polling and input cannot append overlapping output', async t => {
  let tick
  t.mock.method(globalThis, 'setInterval', fn => { tick = fn; return 1 })
  t.mock.method(globalThis, 'clearInterval', () => {})
  const reading = Promise.withResolvers()
  const sending = Promise.withResolvers()
  const model = createTerminalModel(catalog, async action => {
    if (action === 'read') return reading.promise
    if (action === 'input') return sending.promise
    return opened
  }, row.id)
  t.after(model.stop)
  await model.load()
  await model.open()
  tick()
  const sent = model.send('hello')
  reading.resolve({ ...opened, cursor: 1, output: 'A' })
  await new Promise(resolve => setImmediate(resolve))
  sending.resolve({ ...opened, cursor: 2, output: 'AB' })
  await sent
  assert.equal(model.snapshot().output, 'AB')
})

test('terminal history stays bounded and flags missing earlier text', async t => {
  const model = createTerminalModel(catalog, async action => action === 'input'
    ? { ...opened, cursor: 2, output: 'x'.repeat(300000) + 'last' } : opened, row.id)
  t.after(model.stop)
  await model.load()
  await model.open()
  await model.send('hello')
  const { output } = model.snapshot()
  assert.ok(output.length <= 256 * 1024)
  assert.match(output, /Earlier output omitted/)
  assert.ok(output.endsWith('last'))
})
