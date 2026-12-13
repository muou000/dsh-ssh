import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, mkdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { registerSsh } from '../index.js'
import { previewArtifact, withArtifact } from '../lib/artifact.js'
import { fixture } from '../support/host.js'

const binding = { mode: 'deploy', host: 'site', remoteRoot: '/app', source: 'dist' }
const hash = data => createHash('sha256').update(data).digest('hex')

async function build(t) {
  const { project } = await fixture(t)
  const { path } = await project('app')
  const dist = join(path, 'dist')
  await mkdir(dist)
  return { path, dist }
}

test('streaming preserves v2 preview digests, empty files and multi-chunk archive contents', async t => {
  const { path, dist } = await build(t)
  const data = Buffer.alloc(600000, 42)
  data[599999] = 43
  await writeFile(join(dist, 'app.bin'), data)
  await writeFile(join(dist, 'empty'), '')
  await writeFile(join(dist, '.env.local'), 'excluded')
  const mode = (await stat(join(dist, 'app.bin'))).mode & 0o111 ? 0o755 : 0o644
  const digest = hash([
    ['dsh-ssh-release-v2', path, binding], ['f', 'app.bin', mode, hash(data)], ['f', 'empty', mode, hash('')],
  ].map(item => JSON.stringify(item)).join(''))
  const preview = await previewArtifact(path, binding)
  assert.deepEqual(preview, { digest, files: 2, bytes: data.length, skipped: 1, sample: ['app.bin', 'empty'] })
  const archive = await withArtifact(path, binding, digest, undefined, async artifact => {
    const { stdout } = await promisify(execFile)('tar', ['-xOf', artifact.path, './app.bin'], { encoding: 'buffer', timeout: 10000 })
    assert.deepEqual(stdout, data)
    return artifact.path
  })
  await assert.rejects(access(archive), { code: 'ENOENT' })
})

test('preview invalidation, cancellation and failed publishing do not leave usable archives', async t => {
  const { path, dist } = await build(t)
  await writeFile(join(dist, 'file'), 'a')
  const { digest } = await previewArtifact(path, binding)
  let archive
  await assert.rejects(withArtifact(path, binding, digest, undefined, async artifact => {
    archive = artifact.path
    throw new Error('publish failed')
  }), /publish failed/)
  await assert.rejects(access(archive), { code: 'ENOENT' })
  await assert.rejects(withArtifact(path, binding, digest, AbortSignal.abort(), assert.fail), { name: 'AbortError' })
  await writeFile(join(dist, 'file'), 'b')
  await assert.rejects(withArtifact(path, binding, digest, undefined, assert.fail), /preview/)
})

test('agent deployment uses the original workspace, respects read-only and rechecks the target', async t => {
  const { path, dist } = await build(t)
  await writeFile(join(dist, 'file'), 'app')
  const tools = new Map()
  let mode = 'read-only', reads = 0
  const agentTools = {
    register(tool) { tools.set(tool.name, tool.execute) },
    set() {},
  }
  registerSsh({
    tools: agentTools,
    sandboxPolicy: { resolve: () => ({ mode }) },
  }, {
    registry: agentTools,
    bindingFor: async workspace => {
      assert.equal(workspace, path)
      return ++reads === 4 ? { ...binding, host: 'changed' } : binding
    },
    publish: assert.fail,
  })
  const deploy = tools.get('ssh_deploy')
  const exec = { signal: new AbortController().signal, agent: { cwd: dist, session: { header: { cwd: path } } } }
  const { digest } = await deploy({}, exec)
  await assert.rejects(deploy({ action: 'apply', digest }, exec), /只读/)
  mode = 'workspace-write'
  await assert.rejects(deploy({ action: 'apply', digest }, exec), /绑定发生变化/)
})
