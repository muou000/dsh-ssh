import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { apply, registerSsh } from '../index.js'
import { fixture } from '../support/host.js'

test('agent/created finishes SSH registration without bailing out of serial dispatch', async t => {
  const { root, project } = await fixture(t)
  const { path: cwd } = await project('unbound')
  // Exercise the actual Host entry point without requiring an installed DSH in CI.
  const tools = resolve(root, 'node_modules/@deepseek-ai/dsh-tools')
  await mkdir(tools, { recursive: true })
  await writeFile(resolve(root, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh' }))
  await writeFile(resolve(tools, 'pipeline.js'), 'exports.AgentToolRegistry = class extends Map { register() {} }')
  const previous = process.env.DSH_INSTALL_DIR
  process.env.DSH_INSTALL_DIR = root
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_INSTALL_DIR
    else process.env.DSH_INSTALL_DIR = previous
  })

  let registry, created
  await apply({
    agents: { list: () => [] },
    tools: { include(value) { registry = value } },
    on(event, listener) { if (event === 'agent/created') created = listener },
    inject() {},
    systemPrompt: { getSectionOrder() {}, section() {} },
  })
  const agent = { session: { header: { cwd } } }
  const result = await created({ agent })
  assert.deepEqual(registry.get(agent), ['ssh_binding'])
  assert.equal(result, undefined)
  await assert.rejects(created({ agent, signal: AbortSignal.abort() }), { name: 'AbortError' })
})

test('ssh_exec requires explicit binding consent and full access at dispatch', async () => {
  const tools = new Map()
  const agent = { session: { header: { cwd: resolve('app') } } }
  const exec = { agent, signal: new AbortController().signal }
  let mode = 'workspace-write'
  let binding = { host: 'server', remoteRoot: '/app', mode: 'remote' }
  let calls = 0
  const refresh = registerSsh({
    tools: { register(t) { tools.set(t.name, t) }, set() {} },
    sandboxPolicy: { resolve: () => ({ mode }) },
  }, {
    bindingFor: async () => binding,
    executeRemote: async (target, args) => { calls++; assert.equal(target, binding); return args },
  })
  const command = { command: 'cat', stdin: '你好' }
  const run = () => tools.get('ssh_exec').execute(command, exec)
  assert.ok(!(await refresh(agent)).includes('ssh_exec'))
  await assert.rejects(run(), /未授权/)
  binding = { ...binding, allowExec: true }
  assert.ok((await refresh(agent)).includes('ssh_exec'))
  await assert.rejects(run(), /完全访问/)
  mode = 'read-only'
  await assert.rejects(run(), /完全访问/)
  mode = 'danger-full-access'
  assert.deepEqual(await run(), command)
  binding = { ...binding, allowExec: false }
  await assert.rejects(run(), /未授权/)
  assert.equal(calls, 1)
})

test('Agent tools follow the workspace binding and current mode', async () => {
  const definitions = new Map()
  const visible = new WeakMap()
  const registry = {
    register(tool) { definitions.set(tool.name, tool) },
    set(agent, names) {
      assert.ok(names.every(name => definitions.has(name)))
      visible.set(agent, new Set(names))
    },
    get(name, agent) {
      return visible.get(agent)?.has(name) ? definitions.get(name) : undefined
    },
  }
  let binding = null
  const workspace = resolve('project')
  const agent = { session: { header: { cwd: workspace } } }
  const refresh = registerSsh({ tools: registry }, {
    registry,
    bindingFor: async path => {
      assert.equal(path, workspace)
      return binding
    },
  })

  assert.deepEqual(await refresh(agent), ['ssh_binding'])
  assert.equal(registry.get('ssh_status', agent), undefined)

  binding = { mode: 'deploy', host: 'site', remoteRoot: '/app', source: 'dist' }
  assert.deepEqual(await refresh(agent), ['ssh_binding', 'ssh_status', 'ssh_ops', 'ssh_deploy'])
  assert.ok(registry.get('ssh_deploy', agent))
  assert.equal(registry.get('ssh_restart_service', agent), undefined)

  binding = { mode: 'remote', host: 'site', remoteRoot: '/', service: 'web.service' }
  assert.deepEqual(await refresh(agent), ['ssh_binding', 'ssh_status', 'ssh_ops', 'ssh_restart_service'])
  assert.ok(registry.get('ssh_restart_service', agent))
  assert.equal(registry.get('ssh_deploy', agent), undefined)
})
