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
  let setupSidebar
  function register(registry, key, value) {
    assert(!registry.has(key), `${key} is already registered`)
    registry.set(key, value)
    return () => registry.delete(key)
  }
  const sidebarRightTabs = { register: definition => register(types, definition.id, definition) }
  const ctx = {
    uiWorkspace: {},
    workspaces: {},
    sessions: {},
    remoteAccess: {},
    sidebarRightTabs,
    inject(keys, install) {
      if (keys.includes('workspaceChooser')) {
        if (ctx.workspaceChooser) install(ctx)
        return
      }
      setupSidebar = () => {
        if (!keys.every(key => ctx[key] !== undefined)) return
        setupSidebar = undefined
        install(ctx)
      }
    },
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
    ...services,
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
    start(slot) {
      failSlot = slot
      if (client.inject.every(key => ctx[key] !== undefined)) client.apply(ctx)
      setupSidebar?.()
    },
    addSidebar() { ctx.sidebarRightTabs = sidebarRightTabs; setupSidebar?.() },
    stop() {
      setupSidebar = undefined
      for (const dispose of disposers.splice(0).reverse()) dispose()
    },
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

test('sidebar management works without the optional workspace chooser', t => {
  const runtime = setup({ workspaceChooser: undefined })
  t.after(runtime.stop)
  runtime.start()
  assert.equal(runtime.providers.size, 0)
  const page = runtime.slots.get(body).component({ useTabInfo: () => ({ tab: { navigation: { params: { manage: 'yes' } } } }) })
  assert.equal(page.props.dedicated, true)
  assert.equal(typeof page.props.openWorkspace, 'function')
})

test('SSH chooser registers before the sidebar is available and survives its arrival', t => {
  const runtime = setup({ sidebarRightTabs: undefined })
  t.after(runtime.stop)
  runtime.start()
  const provider = runtime.providers.get('ssh')
  assert.equal(typeof provider?.renderInline, 'function')
  assert.equal(runtime.types.size, 0)
  assert.equal(runtime.slots.size, 0)

  runtime.addSidebar()
  assert.equal(runtime.providers.get('ssh'), provider)
  assert.equal(runtime.types.size, 1)
  assert.deepEqual([...runtime.slots.keys()], [body, guide])
})

test('SSH sidebar rolls back a partial registration while keeping the chooser available', () => {
  const runtime = setup()
  for (const failingSlot of [body, guide]) {
    assert.throws(() => runtime.start(failingSlot), /Failed to install/)
    assert.equal(runtime.types.size, 0)
    assert.equal(runtime.slots.size, 0)
    assert.equal(typeof runtime.providers.get('ssh')?.renderInline, 'function')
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

test('SSH chooser forwards dedicated-page options and retains the legacy provider', () => {
  const runtime = setup()
  runtime.start()
  const provider = runtime.providers.get('ssh')
  const options = { busy: true, onPicked() {}, onBack() {}, onCancel() {} }
  assert.equal(typeof provider.description(), 'string')
  const legacy = provider.render(options)
  const inline = provider.renderInline(options)
  const onBusyChange = () => {}
  const dedicated = provider.renderInline({ ...options, dedicated: true, onBusyChange })
  assert.equal(inline.type, legacy.type)
  assert.deepEqual(inline.props, { ...legacy.props, inline: true })
  assert.equal(dedicated.type, inline.type)
  assert.deepEqual(dedicated.props, { ...inline.props, dedicated: true, onBusyChange })
  for (const [key, value] of Object.entries(options)) assert.equal(dedicated.props[key], value)
  runtime.stop()
})

test('SSH local binding stays in the manager and remote creation picks its registered directory', async () => {
  const { createModel } = createSshClient(() => ({}))
  const local = { id: 'local', directory: 'D:/work/site', binding: null }
  const remote = { id: 'remote', directory: 'D:/ssh/site-ops' }
  const requests = []
  const picked = []
  const model = createModel(async (action, body) => {
    requests.push([action, body])
    if (action === 'workspaces') return { workspaces: [local] }
    if (action === 'probe') return { status: 'trusted' }
    if (action === 'bind') return { workspace: { ...local, binding: body.binding } }
    if (action === 'remote') return { workspace: { ...remote, binding: body.binding } }
    throw new Error(`Unexpected request: ${action}`)
  }, undefined, path => picked.push(path))
  await model.load()
  model.begin('local')
  model.field('id', local.id)
  model.field('allowExec', true)
  model.field('host', 'other.example')
  assert.equal(model.snapshot().form.allowExec, false)
  model.field('host', 'server.example')
  model.field('root', '/srv/site')
  await model.submit('save')
  assert.equal(model.snapshot().result.row.id, local.id)
  assert.deepEqual(picked, [])
  model.begin('remote')
  model.field('name', 'site-ops')
  model.field('host', 'server.example')
  model.field('root', '/srv/site')
  await model.submit('save')
  assert.deepEqual(picked, [remote.directory])
  assert.deepEqual(requests.map(([action]) => action), ['workspaces', 'probe', 'bind', 'probe', 'remote'])
  assert.equal(requests[2][1].expected, null)
  assert.equal(requests[2][1].binding.mode, 'deploy')
  assert.equal(requests[4][1].binding.mode, 'remote')
})

test('the guide drops late catalog results and shares subscriptions until last unsubscribe', async t => {
  let cwd = '/a', change, stops = 0
  const runtime = setup({
    sessions: { list: {
      getSnapshot: () => ({ items: [{ sessionId: 's', cwd }] }),
      subscribe(fn) { change = fn; return () => stops++ },
    } },
    workspaces: { list: { getSnapshot: () => ({ items: ['a', 'b'].map(id => ({ workspaceId: id, path: '/' + id })) }) } },
  })
  const first = Promise.withResolvers()
  const response = id => ({ ok: true, json: async () => ({ workspaces: [{ id, binding: { host: id } }] }) })
  const fetch = t.mock.method(globalThis, 'fetch', async () => cwd === '/a' ? first.promise : response('b'))
  runtime.start()
  t.after(runtime.stop)
  const { workspaceSource } = runtime.slots.get(guide).options.inject('s')
  const stopOne = workspaceSource.subscribe(() => {})
  const stopTwo = workspaceSource.subscribe(() => {})
  change()
  assert.equal(fetch.mock.callCount(), 1)
  cwd = '/b'
  change()
  assert.ok(fetch.mock.calls[0].arguments[1].signal.aborted)
  await new Promise(resolve => setImmediate(resolve))
  first.resolve(response('a'))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(workspaceSource.getSnapshot().id, 'b')
  stopOne()
  assert.equal(stops, 0)
  stopTwo()
  assert.equal(stops, 1)
})

test('reusing a remote connection keeps local deployment mode and build directory', async () => {
  const { createModel } = createSshClient(() => ({}))
  const local = { id: 'local', directory: '/local' }
  const source = { id: 'source', directory: '/src', binding: { mode: 'remote', host: 'site', remoteRoot: '/app' } }
  let saved
  const model = createModel(async (action, body) => {
    if (action === 'workspaces') return { workspaces: [local, source] }
    saved = body
    return { workspace: { ...local, binding: body.binding } }
  })
  await model.load()
  model.begin('local')
  model.field('id', 'local')
  model.field('source', 'build')
  model.reuse('source')
  await model.submit('save')
  assert.deepEqual(saved, { id: 'local', expected: null, binding: { mode: 'deploy', host: 'site', remoteRoot: '/app', source: 'build' } })
})
