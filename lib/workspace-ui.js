import { createHash } from 'node:crypto'
import { lstat, realpath } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { bindWorkspace, forgetWorkspace, getBinding, prepareRemoteAnchor, readStoredBinding, unbindWorkspace, validateBinding } from './binding.js'
import { inspectRemote } from './remote.js'
import { probeHost, trustHost } from './host-trust.js'
import { deleteWorkspacePassword, isPasswordBinding, readWorkspacePassword, samePasswordEndpoint, saveWorkspacePassword, validateSshPassword } from './passwords.js'
import { registerSshTerminal } from './terminal.js'

const BASE = '/api/dsh-ssh/manage'
const MAX_BODY = 16 * 1024
export function problem(statusCode, code, message) {
  return Object.assign(new Error(message), { statusCode, code })
}
export function fields(value, allowed) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw problem(400, 'bad-request', '需要 JSON 对象。')
  }
  if (Object.keys(value).some(key => !allowed.includes(key))) {
    throw problem(400, 'bad-request', '请求中含有未支持的字段。')
  }
}

function bindingFrom(value) {
  fields(value, ['mode', 'host', 'remoteRoot', 'source', 'service', 'connection'])
  if (Object.hasOwn(value, 'connection')) fields(value.connection, ['auth', 'user', 'port', 'identityFile'])
  try {
    return validateBinding(value)
  } catch (error) {
    throw problem(400, 'invalid-binding', error.message)
  }
}

function passwordFrom(value) {
  if (value === undefined) return undefined
  try { return validateSshPassword(value) }
  catch { throw problem(400, 'invalid-password', '请填写有效的 SSH 登录密码，单行且最多 1022 个 UTF-8 字节。') }
}

function credentialsOf(ctx) {
  return ctx.get ? ctx.get('credentials') : ctx.credentials
}

function storedPasswordKey(workspace, binding) {
  if (!isPasswordBinding(binding)) return undefined
  const connection = binding.connection
  const endpoint = {
    host: binding.host.toLowerCase(),
    port: connection.port ?? 22,
    user: connection.user,
    auth: 'password',
  }
  const id = createHash('sha256').update(JSON.stringify({ workspace, endpoint })).digest('hex')
  return `dsh-ssh/password-${id}`
}

async function deleteStoredPassword(credentials, workspace, binding) {
  const key = storedPasswordKey(workspace, binding)
  if (key === undefined) return
  if (credentials?.deleteRecord === undefined) throw problem(503, 'credentials-unavailable', 'DSH 凭据服务不可用。')
  await credentials.deleteRecord(key)
}
export function checkOrigin(request) {
  const site = request.headers.get('sec-fetch-site')
  const origin = request.headers.get('origin')
  if (site && site !== 'same-origin' && site !== 'none') throw problem(403, 'forbidden', '只接受同源请求。')
  if (origin === null) return
  // DSH authenticates the HTTP Host and Origin, then constructs a Request at
  // http://dsh.internal. Compare the admitted Host rather than that bridge URL.
  let matches = false
  try {
    const url = new URL(origin)
    const host = request.headers.get('host') ?? new URL(request.url).host
    matches = ['https:', 'http:'].includes(url.protocol) && origin === url.origin
      && new URL(`${url.protocol}//${host}`).host === url.host
  } catch { /* an opaque or malformed Origin is refused */ }
  if (!matches) throw problem(403, 'forbidden', '只接受同源请求。')
}

export async function readJson(request, signal) {
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    throw problem(415, 'media-type', '请使用 application/json。')
  }
  const tooLarge = () => problem(413, 'too-large', '请求正文超过 16 KiB。')
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw tooLarge()
  const reader = request.body?.getReader()
  if (!reader) throw problem(400, 'bad-request', '缺少 JSON 正文。')
  const cancel = () => { void reader.cancel().catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const chunks = []
    let size = 0
    for (;;) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BODY) { cancel(); throw tooLarge() }
      chunks.push(value)
    }
    signal.throwIfAborted()
    try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))) }
    catch { throw problem(400, 'bad-json', '请求正文需要使用有效的 UTF-8 JSON。') }
  } finally {
    signal.removeEventListener('abort', cancel)
    reader.releaseLock()
  }
}

function workspaceView(workspace, binding) {
  return { id: workspace.id, name: workspace.title, directory: workspace.path, binding }
}

const STALE_CODES = new Set(['ENOENT', 'ENOTDIR'])
const INACCESSIBLE_CODES = new Set(['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'])

function staleToken(workspace, stored) {
  const record = stored ?? { workspace: resolve(workspace), binding: null }
  return createHash('sha256').update(JSON.stringify(record)).digest('hex')
}

async function pathIsInaccessible(workspace) {
  try {
    await lstat(workspace.path)
    return false
  } catch (error) {
    if (STALE_CODES.has(error.code)) return true
    return false
  }
}

async function staleFields(workspace) {
  let inaccessible
  try { inaccessible = await pathIsInaccessible(workspace) } catch { return {} }
  if (!inaccessible) return {}
  try {
    const stored = await readStoredBinding(workspace.path)
    return { stale: true, expected: staleToken(workspace.path, stored) }
  } catch {
    return { stale: true }
  }
}

async function readCurrent(workspace) {
  try {
    // Registry paths are canonical. Do not adopt a new symlink where the registered
    // physical directory used to be, even if its destination has a valid binding.
    if (relative(workspace.path, await realpath(workspace.path)) !== '') {
      throw problem(409, 'workspace-unavailable', '该工作区目录已迁移。请在 DSH 中重新添加工作区。')
    }
    return await getBinding(workspace.path)
  } catch (error) {
    if (error.statusCode) throw error
    if (INACCESSIBLE_CODES.has(error.code)) {
      throw problem(409, 'workspace-unavailable', '无法访问工作区目录或其绑定记录。')
    }
    throw problem(500, 'binding-unreadable', '读取工作区绑定失败。请检查本机绑定记录。')
  }
}

// Register on a context injected with connection + workspaceRegistry. Exact
// Connection Fetch routes admit only the owner Peer, including on Desktop.
export function registerWorkspaceUi(ctx, { inspect = inspectRemote, probe = probeHost, trust = trustHost } = {}) {
  const registry = ctx.workspaceRegistry
  const lifetime = new AbortController()
  ctx.effect(() => () => lifetime.abort())

  registerSshTerminal(ctx)

  // Two GUI clients may submit a form based on the same snapshot. Put the
  // check and mutation in the same queue. No network probe runs in this queue.
  let tail = Promise.resolve()
  function mutate(signal, action) {
    const result = tail.then(() => { signal.throwIfAborted(); return action() })
    tail = result.catch(() => {})
    return result
  }

  async function passwordFromSource(sourceId, binding) {
    if (typeof sourceId !== 'string' || !sourceId || sourceId.length > 256) {
      throw problem(400, 'password-source', '复用 SSH 凭据需要有效的来源工作区。')
    }
    const source = registry.get(sourceId)
    if (!source) throw problem(404, 'unknown-workspace', '凭据来源工作区已移除，请刷新列表。')
    const current = await readCurrent(source)
    if (!isPasswordBinding(current) || !samePasswordEndpoint(current, binding)) {
      throw problem(409, 'password-source', '来源工作区与当前服务器账号不一致，请刷新后重新选择。')
    }
    return readWorkspacePassword(credentialsOf(ctx), source.path, current)
  }

  async function passwordFor(body, binding, signal) {
    signal.throwIfAborted()
    const supplied = passwordFrom(body.password)
    if (!isPasswordBinding(binding)) {
      if (supplied !== undefined || body.reuseFrom !== undefined) throw problem(400, 'invalid-password', '请在密码认证模式下输入登录密码。')
      return undefined
    }
    if (supplied !== undefined) return supplied
    if (body.reuseFrom !== undefined) return passwordFromSource(body.reuseFrom, binding)
    const hasId = body.id !== undefined
    const hasExpected = body.expected !== undefined
    if (!hasId && !hasExpected) throw problem(400, 'password-required', '请填写此服务器账号的 SSH 密码。')
    if (!hasId || !hasExpected || typeof body.id !== 'string' || body.expected === null) {
      throw problem(400, 'password-scope', '复用 SSH 密码需要工作区 id 和编辑前的绑定。')
    }
    const workspace = registry.get(body.id)
    if (!workspace) throw problem(404, 'unknown-workspace', '此工作区已移除，请刷新列表。')
    const current = await readCurrent(workspace)
    const expected = bindingFrom(body.expected)
    if (!isDeepStrictEqual(current, expected) || !samePasswordEndpoint(current, binding)) {
      throw problem(409, 'password-scope', 'SSH 密码只可复用于同一工作区和同一主机身份。请重新输入密码。')
    }
    return readWorkspacePassword(credentialsOf(ctx), workspace.path, current)
  }

  async function commitBinding(dir, current, next, password) {
    const oldAuth = isPasswordBinding(current), newAuth = isPasswordBinding(next)
    const same = oldAuth && newAuth && samePasswordEndpoint(current, next)
    if (password !== undefined && !newAuth) throw problem(400, 'invalid-password', '只有密码认证的绑定可以保存密码。')
    const store = oldAuth || newAuth ? credentialsOf(ctx) : undefined
    if ((oldAuth || newAuth) && (!store?.readRecord || !store.modifyRecord || !store.deleteRecord)) {
      throw problem(503, 'credentials-unavailable', 'DSH 凭据服务不可用。')
    }
    const oldSecret = oldAuth ? await readWorkspacePassword(store, dir, current) : undefined
    if (newAuth && password === undefined && !(same && oldSecret)) {
      throw problem(400, 'password-required', '请输入此工作区和服务器账号的登录密码。')
    }
    const put = newAuth && password !== undefined
    const previousTargetSecret = put ? (same ? oldSecret : await readWorkspacePassword(store, dir, next)) : undefined
    const changed = !isDeepStrictEqual(current, next)
    let stored = false, bound = false
    try {
      if (put) { await saveWorkspacePassword(store, dir, next, password); stored = true }
      if (changed) {
        if (next) await bindWorkspace(dir, next, { replace: !!current })
        else await unbindWorkspace(dir)
        bound = true
      }
      if (oldAuth && !same) await deleteWorkspacePassword(store, dir, current)
    } catch (error) {
      if (bound) {
        if (oldAuth && oldSecret) await saveWorkspacePassword(store, dir, current, oldSecret)
        if (current) await bindWorkspace(dir, current, { replace: true }); else await unbindWorkspace(dir)
      }
      if (stored) {
        if (previousTargetSecret) await saveWorkspacePassword(store, dir, next, previousTargetSecret)
        else await deleteWorkspacePassword(store, dir, next)
      }
      throw error
    }
  }
  async function workspaces(_body, signal) {
    const entries = registry.list()
    const rows = []
    for (let left = 0; left < entries.length; left += 8) {
      signal.throwIfAborted()
      rows.push(...await Promise.all(entries.slice(left, left + 8).map(async entry => {
        try { return workspaceView(entry, await readCurrent(entry)) }
        catch (error) { return { ...workspaceView(entry, null), error: error.message, ...await staleFields(entry) } }
      })))
    }
    return { workspaces: rows }
  }

  function change(body, signal, unbind) {
    fields(body, unbind ? ['id', 'expected'] : ['id', 'expected', 'binding', 'password', 'reuseFrom'])
    const password = unbind ? undefined : passwordFrom(body.password)
    const reuseFrom = unbind ? undefined : body.reuseFrom
    if (reuseFrom !== undefined && (typeof reuseFrom !== 'string' || !reuseFrom || reuseFrom.length > 256)) {
      throw problem(400, 'password-source', '复用 SSH 凭据需要有效的来源工作区。')
    }
    if (typeof body.id !== 'string' || !body.id || body.id.length > 256) throw problem(400, 'bad-request', '请选择已登记的工作区。')
    if (!Object.hasOwn(body, 'expected')) throw problem(400, 'missing-expected', '缺少编辑前的绑定，请刷新工作区列表。')
    const expected = body.expected === null ? null : bindingFrom(body.expected)
    const next = unbind ? null : bindingFrom(body.binding)
    return mutate(signal, async () => {
      const workspace = registry.get(body.id)
      if (!workspace) throw problem(404, 'unknown-workspace', '此工作区已移除，请刷新列表。')
      const current = await readCurrent(workspace)
      signal.throwIfAborted()
      if (registry.get(body.id) !== workspace) throw problem(409, 'conflict', '工作区已更改，请刷新列表。')
      if (!isDeepStrictEqual(current, expected)) throw problem(409, 'conflict', '绑定在编辑期间发生变化，请刷新后重试。')
      let inherited
      if (reuseFrom !== undefined && isPasswordBinding(next)) inherited = await passwordFromSource(reuseFrom, next)
      await commitBinding(workspace.path, current, next, password ?? inherited)
      return { workspace: workspaceView(workspace, next) }
    })
  }

  function forget(body, signal) {
    fields(body, ['id', 'expected'])
    if (typeof body.id !== 'string' || !body.id || body.id.length > 256) throw problem(400, 'bad-request', '请选择已登记的工作区。')
    if (!Object.hasOwn(body, 'expected')) throw problem(400, 'missing-expected', '缺少失效绑定的确认令牌，请刷新工作区列表。')
    if (typeof body.expected !== 'string' || !body.expected || body.expected.length > 256) {
      throw problem(400, 'bad-request', '失效绑定的确认令牌无效，请刷新工作区列表。')
    }
    return mutate(signal, async () => {
      const workspace = registry.get(body.id)
      if (!workspace) throw problem(404, 'unknown-workspace', '此工作区已移除，请刷新列表。')
      if (!(await pathIsInaccessible(workspace))) {
        throw problem(409, 'conflict', '该工作区目录已恢复，请刷新工作区列表。')
      }
      const stored = await readStoredBinding(workspace.path)
      const expected = staleToken(workspace.path, stored)
      if (body.expected !== expected) throw problem(409, 'conflict', '失效绑定记录已变化，请刷新工作区列表。')
      signal.throwIfAborted()
      if (!(await pathIsInaccessible(workspace))) {
        throw problem(409, 'conflict', '该工作区目录已恢复，请刷新工作区列表。')
      }
      if (stored) {
        const credentials = credentialsOf(ctx)
        const passwordKey = storedPasswordKey(stored.workspace, stored.binding)
        let previousSecret
        if (passwordKey !== undefined && credentials?.readRecord) {
          const record = await credentials.readRecord(passwordKey)
          if (record?.kind === 'api-key' && typeof record.key === 'string') previousSecret = record.key
        }
        try {
          await deleteStoredPassword(credentials, stored.workspace, stored.binding)
          signal.throwIfAborted()
          await forgetWorkspace(workspace.path, stored)
        } catch (error) {
          if (previousSecret !== undefined && passwordKey !== undefined && credentials?.modifyRecord) {
            try { await credentials.modifyRecord(passwordKey, async () => ({ kind: 'api-key', key: previousSecret })) } catch {}
          }
          throw error
        }
      }
      return { removed: workspace.id }
    })
  }

  function createRemote(body, signal) {
    fields(body, ['name', 'binding', 'password'])
    const binding = bindingFrom(body.binding)
    const password = passwordFrom(body.password)
    if (binding.mode !== 'remote') throw problem(400, 'invalid-binding', '创建运维工作区时请选择纯远程模式。')
    return mutate(signal, async () => {
      let directory
      try { directory = await prepareRemoteAnchor(body.name) }
      catch (error) {
        if (error.message.startsWith('name must')) throw problem(400, 'invalid-name', error.message)
        if (error.message.includes('empty local directory')) throw problem(409, 'conflict', '该名称对应的本地目录已被使用。请更换名称。')
        throw error
      }
      const previous = await getBinding(directory)
      if (previous && !isDeepStrictEqual(previous, binding)) throw problem(409, 'conflict', '该名称已有不同绑定。请更换名称或在列表中编辑。')
      const reused = registry.list().some(entry => entry.path === directory)
      await commitBinding(directory, previous, binding, password)
      // Once the anchor has been bound, finish registration even if the caller
      // disconnects. The same name and binding can safely retry an interrupted call.
      try {
        const workspace = await registry.create(directory, body.name)
        return { workspace: workspaceView(workspace, binding), reused }
      } catch {
        throw problem(500, 'registration-failed', '绑定已保存，但 DSH 工作区登记失败。请用相同名称和绑定重试。')
      }
    })
  }

  const endpoints = {
    workspaces,
    bind: (body, signal) => change(body, signal, false),
    unbind: (body, signal) => change(body, signal, true),
    forget,
    remote: createRemote,
    async test(body, signal) {
      fields(body, ['binding', 'password', 'id', 'expected', 'reuseFrom'])
      const binding = bindingFrom(body.binding)
      const password = await passwordFor(body, binding, signal)
      const options = { signal }
      if (password !== undefined) options.password = password
      return { status: await inspect(binding, options) }
    },
    probe(body, signal) {
      fields(body, ['binding'])
      return probe(bindingFrom(body.binding), { signal })
    },
    trust(body, signal) {
      fields(body, ['binding', 'challenge', 'fingerprint'])
      if (typeof body.challenge !== 'string' || !body.challenge || typeof body.fingerprint !== 'string' || !body.fingerprint) {
        throw problem(400, 'bad-request', '请核对所显示的主机指纹后再确认。')
      }
      return trust(bindingFrom(body.binding), { challenge: body.challenge, fingerprint: body.fingerprint }, { signal })
    },
  }
  for (const [name, handle] of Object.entries(endpoints)) {
    const method = name === 'workspaces' ? 'GET' : 'POST'
    const response = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
    ctx.connection.fetch.register({
      path: `${BASE}/${name}`, methods: [method], requestBody: method === 'GET' ? 'buffered' : 'streaming',
      async fetch(request) {
        const signal = AbortSignal.any([lifetime.signal, request.signal])
        try {
          signal.throwIfAborted()
          if (request.method !== method) throw problem(405, 'method', `此接口要求使用 ${method}。`)
          checkOrigin(request)
          const body = method === 'POST' ? await readJson(request, signal) : undefined
          signal.throwIfAborted()
          return response(await handle(body, signal))
        } catch (error) {
          if (signal.aborted) return response({ error: 'cancelled', message: '操作已取消。' }, 499)
          if (Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode <= 599) {
            return response({ error: error.code, message: error.message }, error.statusCode)
          }
          if (['test', 'probe', 'trust'].includes(name)) {
            return response({ error: 'connection-failed', message: String(error.message).slice(0, 2048) }, 502)
          }
          return response({ error: 'operation-failed', message: '工作区操作失败，请检查数据目录及注册状态。' }, 500)
        }
      },
    })
  }
}
