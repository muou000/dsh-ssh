import assert from 'node:assert/strict'
import test from 'node:test'
import { createSshClient } from '../client/ssh.js'

const terminal = '@muou000/dsh-ssh/terminal'
const body = 'sidebar.right.pane.tab'
const guide = 'sidebar.right.tab.guide.entry'

function setup(services = {}) {
  const types = new Map()
  const slots = new Map()
  const providers = new Map()
  const disposers = []
  const client = createSshClient(() => ({ createElement: (type, props) => ({ type, props }) }))
  let failSlot
  function register(registry, key, value) {
    assert(!registry.has(key), `${key} is already registered`)
    registry.set(key, value)
    return () => registry.delete(key)
  }
  const ctx = {
    ...services,
    effect(install) {
      const collected = []
      const stop = () => { for (const dispose of collected.splice(0).reverse()) dispose() }
      try {
        const result = install()
        if (typeof result === 'function') collected.push(result)
        else for (const dispose of result) collected.push(dispose)
      } catch (error) {
        stop()
        throw error
      }
      disposers.push(stop)
      return stop
    },
    locale: { register: () => () => {}, bind: () => key => key },
    workspaceChooser: { register: provider => register(providers, provider.id, provider) },
    sidebarRightTabs: { register: definition => register(types, definition.id, definition) },
    slots: {
      inject(name, install) {
        if (name === failSlot) throw new Error(`Failed to install ${name}`)
        return install()
      },
      register(options, component) {
        assert(!Object.hasOwn(options.children ?? {}, guide), 'The shipped guide already owns this slot')
        return register(slots, options.name, { options, component })
      },
    },
  }
  return {
    types, slots, providers,
    start: (slot = undefined) => { failSlot = slot; client.apply(ctx) },
    stop: () => { for (const dispose of disposers.splice(0).reverse()) dispose() },
  }
}

test('SSH sidebar registers one type, body and guide across unload and reload', () => {
  const runtime = setup()
  for (let epoch = 0; epoch < 2; epoch++) {
    runtime.start()
    assert.equal(runtime.types.get(terminal).kind, 'dsh-ssh-terminal')
    assert.equal(runtime.types.get(terminal).guide[0].id, 'open')
    assert.deepEqual([...runtime.slots.keys()], [body, guide])
    assert([...runtime.slots.values()].every(({ options }) => options.key === terminal))
    runtime.stop()
    assert.equal(runtime.types.size, 0)
    assert.equal(runtime.slots.size, 0)
    assert.equal(runtime.providers.size, 0)
  }
})

test('SSH sidebar rolls back a partially registered type and can be retried', () => {
  const runtime = setup()
  for (const failingSlot of [body, guide]) {
    assert.throws(() => runtime.start(failingSlot), /Failed to install/)
    assert.equal(runtime.types.size, 0)
    assert.equal(runtime.slots.size, 0)
    runtime.stop()
  }
  runtime.start()
  assert.equal(runtime.types.size, 1)
  runtime.stop()
})

test('SSH guide loads the binding for the current session workspace', { timeout: 1000 }, async t => {
  const cwd = 'D:/work/site'
  const row = { id: 'w1', directory: cwd, binding: { host: 'site.example.com' } }
  const runtime = setup({
    sessions: { list: { getSnapshot: () => ({ items: [{ sessionId: 's1', cwd }] }) } },
    workspaces: { list: { getSnapshot: () => ({ items: [{ workspaceId: row.id, path: cwd }] }) } },
  })
  t.after(runtime.stop)
  const fetchCatalog = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true, json: async () => ({ workspaces: [row] }),
  }))
  runtime.start()
  const { workspaceSource } = runtime.slots.get(guide).options.inject('s1')
  await new Promise(resolve => {
    const stop = workspaceSource.subscribe(() => { stop(); resolve() })
  })
  assert.deepEqual(workspaceSource.getSnapshot(), row)
  assert.equal(fetchCatalog.mock.callCount(), 1)
  const [url, options] = fetchCatalog.mock.calls[0].arguments
  assert.equal(url, 'api/dsh-ssh/manage/workspaces')
  assert(options.signal instanceof AbortSignal)
})

test('SSH opts into inline chooser and retains the legacy provider', () => {
  const runtime = setup()
  runtime.start()
  const provider = runtime.providers.get('ssh')
  const options = { busy: true, onPicked() {}, onCancel() {} }
  assert.equal(typeof provider.description(), 'string')
  const legacy = provider.render(options)
  const inline = provider.renderInline(options)
  assert.equal(inline.type, legacy.type)
  assert.deepEqual(inline.props, { ...legacy.props, inline: true })
  assert.equal(inline.props.onPicked, options.onPicked)
  assert.equal(inline.props.onCancel, options.onCancel)
  assert.equal(inline.props.busy, options.busy)
  runtime.stop()
})
