import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import { previewArtifact, withArtifact } from '../lib/artifact.js'
import { createRemoteClient } from '../lib/remote.js'
import { fixture } from '../support/host.js'

for (const stream of ['stdout', 'stderr']) {
  test(`a remote ${stream} error terminates the transport and rejects the operation`, { timeout: 3000 }, async () => {
    const killed = []
    const client = createRemoteClient(() => {
      const child = Object.assign(new EventEmitter(), {
        stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
        kill(signal) { killed.push(signal); child.emit('close', null, signal) },
      })
      child.stdin.resume()
      child.stdin.once('finish', () => child[stream].emit('error', new Error('stream closed')))
      return child
    })
    await assert.rejects(client.inspectRemote({ mode: 'remote', host: 'site', remoteRoot: '/' }), /stream closed/)
    assert.deepEqual(killed, ['SIGKILL'])
  })
}

test('invalid offsets and log offsets are rejected before transport', async () => {
  const client = createRemoteClient(() => assert.fail('unexpected transport'))
  const binding = { host: 'site', mode: 'remote', remoteRoot: '/' }
  for (const offset of [-1, 1.5, 2 ** 53]) {
    await assert.rejects(client.operateRemote(binding, { action: 'read', path: 'file', offset }), /offset/)
  }
  await assert.rejects(client.operateRemote(binding, { action: 'logs', offset: 1 }), /Unexpected/)
})

test('ssh_exec rejects invalid frames and cannot be invoked through ssh_ops', async () => {
  const client = createRemoteClient(() => assert.fail('unexpected transport'))
  const b = { mode: 'remote', host: 'site', remoteRoot: '/' }
  await assert.rejects(client.execRemote(b, { command: 'pwd' }), /disabled/)
  b.allowExec = true
  await assert.rejects(client.operateRemote(b, { action: 'exec' }), /Unknown/)
  await assert.rejects(client.execRemote(b, { command: ' ' }), /Invalid command/)
  await assert.rejects(client.execRemote(b, { command: 'pwd', timeoutSeconds: 21 }), /timeoutSeconds/)
  await assert.rejects(client.execRemote(b, { command: 'cat', stdin: '界'.repeat(12000) }), /32 KiB/)
})

const linux = { skip: process.platform !== 'linux', timeout: 15000 }

test('Linux worker receives a real archive, switches current, and reads the new release', linux, async t => {
  const { project, root } = await fixture(t)
  const { path } = await project('app')
  const binding = { host: 'test', mode: 'deploy', remoteRoot: join(root, 'remote'), source: 'dist' }
  await mkdir(join(path, 'dist'))
  // Run only the worker locally, with the production bootstrap and stdin framing.
  const client = createRemoteClient((command, args, options) => {
    assert.equal(command, 'ssh')
    const match = /^exec python3 -I -B -c '([^']+)'$/.exec(args.at(-1))
    return spawn('python3', ['-I', '-B', '-c', match[1]], { ...options, timeout: 5000 })
  })
  assert.equal((await client.inspectRemote(binding)).exists, false)
  const result = await client.execRemote({ ...binding, remoteRoot: path, allowExec: true }, {
    command: 'cat; printf warning >&2; exit 9', stdin: '你好',
  })
  assert.equal(result.stdout, '你好')
  assert.equal(result.stderr, 'warning')
  assert.equal(result.exitCode, 9)
  let previous = null
  for (const text of ['first', 'second']) {
    await writeFile(join(path, 'dist', 'index.txt'), text)
    const { digest } = await previewArtifact(path, binding)
    const result = await withArtifact(path, binding, digest, undefined, archive => client.publishRemote(binding, archive))
    assert.equal(result.previous, previous)
    previous = result.current
    assert.equal((await client.inspectRemote(binding)).current, result.current)
    const read = await client.operateRemote(binding, { action: 'read', path: 'current/index.txt' })
    assert.equal(read.text, text)
  }
})
