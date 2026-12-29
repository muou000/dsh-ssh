import { realpath } from 'node:fs/promises'
import { relative } from 'node:path'
import { getBinding } from './binding.js'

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

export function credentialsOf(ctx) {
  return ctx.get ? ctx.get('credentials') : ctx.credentials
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

const INACCESSIBLE_CODES = new Set(['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'])

// Snapshot the canonical main directory; DSH 0.4 no longer exposes Workspace.path.
export function workspaceRecord(registry, entry) {
  if (!entry || entry.defaultEnvironmentId == null) return entry
  const path = registry.environments.mainDirectory(entry.defaultEnvironmentId)
  return { id: entry.id, title: entry.title, path, entry }
}

export async function readCurrent(workspace) {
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
