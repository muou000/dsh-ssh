import assert from 'node:assert/strict'
import { mkdir, rmdir } from 'node:fs/promises'
import test from 'node:test'
import { bindWorkspace, getBinding, readStoredBinding, validateBinding } from '../lib/binding.js'
import { registerWorkspaceUi } from '../lib/workspace-ui.js'
import { fixture } from '../support/host.js'

const binding = { mode: 'remote', host: 'site', remoteRoot: '/app' }

test('execution permission round trips only as an explicit boolean and can be revoked', async t => {
  const { ctx, project, call } = await fixture(t)
  const { id, path } = await project('exec')
  registerWorkspaceUi(ctx)
  const save = (expected, allowExec) => call('manage/bind', { id, expected, binding: { ...binding, allowExec } })
  assert.equal((await save(null, 'true')).status, 400)
  assert.equal((await save(null, true)).status, 200)
  const current = await getBinding(path)
  assert.equal(current.allowExec, true)
  assert.equal((await save(current, false)).status, 200)
  assert.deepEqual(await getBinding(path), binding)
})

test('shared directories retain workspace identity across batches and refresh on the next list', async t => {
  const { ctx, project, call } = await fixture(t)
  const shared = await project('shared')
  const other = await project('other')
  const registry = ctx.workspaceRegistry
  for (let i = 0; i < 9; i++) await registry.create(shared.path, `alias-${i}`)
  await bindWorkspace(other.path, { ...binding, host: 'separate' })
  registerWorkspaceUi(ctx)
  for (const host of ['first', 'updated']) {
    await bindWorkspace(shared.path, { ...binding, host }, { replace: true })
    const { status, data } = await call('manage/workspaces')
    assert.equal(status, 200)
    assert.deepEqual(data.workspaces.map(row => [row.id, row.name, row.binding.host]),
      registry.list().map(row => [row.id, row.title, row === other ? 'separate' : host]))
  }
})

test('environment workspaces resolve their main directory for listing and binding', async t => {
  const { ctx, project, call } = await fixture(t)
  const row = await project('app')
  const directory = row.path
  delete row.path
  row.defaultEnvironmentId = 'env'
  ctx.workspaceRegistry.environments = { mainDirectory(id) { assert.equal(id, 'env'); return directory } }
  registerWorkspaceUi(ctx)
  assert.equal((await call('manage/bind', { id: row.id, expected: null, binding })).status, 200)
  assert.deepEqual((await call('manage/workspaces')).data.workspaces[0].binding, binding)
  assert.equal((await call('manage/unbind', { id: row.id, expected: binding })).status, 200)
})

test('both route families reject malformed or oversized bodies before dispatch', async t => {
  const { ctx, call } = await fixture(t)
  registerWorkspaceUi(ctx)
  for (const route of ['manage/bind', 'terminal/open']) {
    assert.equal((await call(route, [])).status, 400)
    assert.equal((await call(route, { id: 'x'.repeat(16384) })).status, 413)
  }
})

test('only missing workspaces with a stored binding offer record removal', async t => {
  const { ctx, project, call } = await fixture(t)
  const row = await project('app')
  registerWorkspaceUi(ctx)
  await bindWorkspace(row.path, binding)
  await rmdir(row.path)
  const view = async () => (await call('manage/workspaces')).data.workspaces[0]
  const { id, expected } = await view()
  assert.equal(typeof expected, 'string')
  await mkdir(row.path)
  assert.equal((await call('manage/forget', { id, expected })).status, 409)
  await rmdir(row.path)
  assert.equal((await call('manage/forget', { id, expected })).status, 200)
  assert.equal(await readStoredBinding(row.path), null)
  assert.equal(await view(), undefined)
  assert.equal((await call('manage/forget', { id, expected })).status, 409)
})

test('two clients editing the same original binding cannot overwrite each other', async t => {
  const { ctx, project, call } = await fixture(t)
  const row = await project('app')
  registerWorkspaceUi(ctx)
  const changes = ['one', 'two'].map(host => call('manage/bind', { id: row.id, expected: null, binding: { ...binding, host } }))
  const replies = await Promise.all(changes)
  assert.deepEqual(replies.map(r => r.status).sort(), [200, 409])
  const winner = replies.find(r => r.status === 200).data.workspace.binding
  assert.deepEqual(await getBinding(row.path), winner)
  assert.deepEqual(await bindWorkspace(row.path, winner), winner)
  assert.equal((await call('manage/unbind', { id: row.id, expected: winner })).status, 200)
  assert.equal(await getBinding(row.path), null)
})

test('binding saves refresh Agent tool visibility after persistence', async t => {
  const { ctx, project, call } = await fixture(t)
  const row = await project('app')
  const changed = []
  registerWorkspaceUi(ctx, { onBindingChanged: async workspace => changed.push(workspace) })
  const result = await call('manage/bind', { id: row.id, expected: null, binding })
  assert.equal(result.status, 200)
  assert.deepEqual(changed, [row.path])
})

test('direct endpoint and deployment path normalization are stable across saves', () => {
  const normalized = validateBinding({ mode: 'deploy', connection: {}, host: '[2001:0db8::1]', remoteRoot: '/app/./', source: 'build\\dist/', service: 'site' })
  assert.deepEqual(normalized, { mode: 'deploy', connection: { port: 22 }, host: '2001:db8::1', remoteRoot: '/app', source: 'build/dist', service: 'site.service' })
  assert.deepEqual(validateBinding(normalized), normalized)
})
