import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import test from 'node:test'
import { registerSsh } from '../index.js'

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
