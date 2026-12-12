import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { relative } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { getBinding } from './binding.js'
import { readWorkspacePassword } from './passwords.js'
import { createAskpassSession, passwordSshEnvironment, passwordSshOptions } from './askpass.js'
import { sshConnectionArgs } from './host-trust.js'
import { checkOrigin, fields, problem, readJson } from './workspace-ui.js'

const BASE = '/api/dsh-ssh/terminal'
const MAX_INPUT_BYTES = 12 * 1024
const MAX_OUTPUT_BYTES = 256 * 1024
const MAX_SESSIONS = 16
const SSH_OPTIONS = [
  '-tt', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
  '-o', 'ConnectTimeout=10', '-o', 'ConnectionAttempts=1',
  '-o', 'ServerAliveInterval=10', '-o', 'ServerAliveCountMax=2',
  '-o', 'ClearAllForwardings=yes', '-o', 'ForwardAgent=no', '-o', 'ForwardX11=no',
  '-o', 'PermitLocalCommand=no', '-o', 'RemoteCommand=none',
  '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'UpdateHostKeys=no',
  '-o', 'LogLevel=ERROR',
]

function wait(ms) {
  return new Promise(resolve => {
    const timer = setTimeout(resolve, ms)
    timer.unref()
  })
}

function terminalError(code, message, statusCode = 400) {
  return problem(statusCode, code, message)
}

function cleanDiagnostic(error) {
  return String(error?.message || 'SSH terminal error').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 2048)
}

function sessionId(value) {
  if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/i.test(value)) {
    throw terminalError('bad-session', '无效的 SSH 终端会话。')
  }
  return value
}

function validateInput(value) {
  if (typeof value !== 'string' || value.includes('\u0000') || Buffer.byteLength(value, 'utf8') > MAX_INPUT_BYTES) {
    throw terminalError('input-too-large', `终端输入不能超过 ${MAX_INPUT_BYTES} 个 UTF-8 字节且不能包含 NUL。`)
  }
}

function cursor(value) {
  if (value === undefined) return 0
  if (!Number.isSafeInteger(value) || value < 0) throw terminalError('bad-cursor', '无效的终端输出游标。')
  return value
}

async function currentBinding(registry, id) {
  if (typeof id !== 'string' || !id || id.length > 256) throw terminalError('bad-workspace', '请选择有效的 SSH 工作区。')
  const workspace = registry.get(id)
  if (!workspace) throw terminalError('unknown-workspace', 'SSH 工作区已移除，请刷新列表。', 404)
  let canonical
  try {
    canonical = await realpath(workspace.path)
    if (relative(workspace.path, canonical) !== '') throw terminalError('workspace-unavailable', '该工作区目录已迁移，请在 DSH 中重新添加工作区。', 409)
    const binding = await getBinding(workspace.path)
    if (!binding) throw terminalError('unbound-workspace', '此工作区尚未保存 SSH 绑定，请先在「SSH 工作区」中配置。', 409)
    return { workspace, binding }
  } catch (error) {
    if (error.statusCode) throw error
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(error.code)) {
      throw terminalError('workspace-unavailable', '无法访问工作区目录或绑定记录。', 409)
    }
    throw terminalError('binding-unreadable', '读取 SSH 绑定失败。', 500)
  }
}

function credentialsOf(ctx) {
  return ctx.get ? ctx.get('credentials') : ctx.credentials
}

function shellQuote(value) {
  return `'${value.replaceAll("'", "'\\''")}'`
}

class SshTerminalSession {
  static async open(binding, password, spawnProcess = spawn) {
    const passwordAuth = binding.connection?.auth === 'password'
    if (passwordAuth && (!password || typeof password !== 'string')) {
      throw terminalError('password-required', '此绑定缺少 SSH 登录密码，请在「SSH 工作区」编辑并重新保存。', 409)
    }
    const connectionArgs = await sshConnectionArgs(binding)
    let askpass
    if (passwordAuth) askpass = await createAskpassSession(password)
    const options = {
      cwd: process.platform === 'win32' ? `${process.env.SystemRoot || 'C:\\Windows'}\\System32` : '/',
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
      ...(askpass === undefined ? {} : { env: passwordSshEnvironment(askpass, process.env) }),
    }
    const commandOptions = passwordAuth ? passwordSshOptions(SSH_OPTIONS) : SSH_OPTIONS
    let child
    try {
      child = spawnProcess('ssh', [...commandOptions, ...connectionArgs, '--', binding.host], options)
    } catch (error) {
      await askpass?.dispose()
      throw error
    }
    const session = new SshTerminalSession(child, askpass)
    session.start()
    try {
      await session.write(`cd -- ${shellQuote(binding.remoteRoot)}\r`)
      return session
    } catch (error) {
      await session.close()
      throw error
    }
  }

  constructor(child, askpass) {
    this.id = randomUUID()
    this.child = child
    this.askpass = askpass
    this.status = 'running'
    this.cursor = 0
    this.chunks = []
    this.bytes = 0
    this.truncatedThrough = 0
    this.closePromise = undefined
    this.done = Promise.withResolvers()
  }

  start() {
    const appendText = text => {
      if (!text) return
      this.cursor++
      let size = Buffer.byteLength(text)
      if (size > MAX_OUTPUT_BYTES) {
        const encoded = Buffer.from(text)
        let start = size - MAX_OUTPUT_BYTES
        // Skip a split code point instead of re-encoding replacement characters.
        while ((encoded[start] & 0xc0) === 0x80) start++
        text = encoded.toString('utf8', start)
        size -= start
        this.truncatedThrough = this.cursor
      }
      while (this.bytes + size > MAX_OUTPUT_BYTES) {
        const dropped = this.chunks.shift()
        this.bytes -= dropped.size
        this.truncatedThrough = Math.max(this.truncatedThrough, dropped.cursor)
      }
      this.chunks.push({ cursor: this.cursor, text, size })
      this.bytes += size
    }
    const report = error => appendText(`[ssh] ${cleanDiagnostic(error)}\n`)
    const decoders = []
    for (const stream of [this.child.stdout, this.child.stderr]) {
      if (!stream) continue
      const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
      decoders.push(decoder)
      stream.on('data', chunk => appendText(decoder.decode(chunk, { stream: true })))
      stream.on('error', report)
    }
    // Writable streams emit 'error' as well as calling the write callback.
    this.child.stdin?.on('error', report)
    this.child.once('error', error => {
      report(error)
      this.status = 'failed'
      this.done.resolve()
    })
    this.child.once('close', (code, signal) => {
      for (const decoder of decoders) appendText(decoder.decode())
      if (this.status === 'running') this.status = code === 0 ? 'exited' : 'failed'
      this.exitCode = code
      this.signal = signal
      this.done.resolve()
      void this.askpass?.dispose()
    })
  }

  snapshot(after = 0) {
    const count = Math.max(0, Math.min(this.chunks.length, this.cursor - after))
    const output = count ? this.chunks.slice(-count).map(chunk => chunk.text).join('') : ''
    return { sessionId: this.id, output, cursor: this.cursor, status: this.status, truncated: after < this.truncatedThrough }
  }

  write(data) {
    validateInput(data)
    if (this.status !== 'running' || this.child.stdin?.destroyed) throw terminalError('session-exited', 'SSH 终端已退出，请重新连接。', 409)
    return new Promise((resolve, reject) => {
      this.child.stdin.write(data, error => error ? reject(terminalError('write-failed', cleanDiagnostic(error), 502)) : resolve())
    })
  }

  async close() {
    if (this.closePromise) return this.closePromise
    this.closePromise = (async () => {
      if (this.status === 'running') {
        try { this.child.stdin.end() } catch {}
        const timeout = setTimeout(() => { try { this.child.kill('SIGTERM') } catch {} }, 1000)
        timeout.unref()
        await Promise.race([this.done.promise, wait(4000)])
        clearTimeout(timeout)
        if (this.status === 'running') {
          try { this.child.kill('SIGKILL') } catch {}
          await Promise.race([this.done.promise, wait(1000)])
        }
      }
      await this.askpass?.dispose()
    })()
    return this.closePromise
  }
}

export function registerSshTerminal(ctx, { registry = ctx.workspaceRegistry, credentials = credentialsOf(ctx), spawnProcess = spawn } = {}) {
  const sessions = new Map()
  let opening = 0
  const lifetime = new AbortController()
  ctx.effect(() => async () => {
    lifetime.abort()
    await Promise.all([...sessions.values()].map(session => session.close()))
    sessions.clear()
  }, 'dsh-ssh: close SSH terminals')

  const response = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
  const endpoint = async (name, body, signal) => {
    signal.throwIfAborted()
    if (name === 'open') {
      fields(body, ['id', 'expected'])
      const { workspace, binding } = await currentBinding(registry, body.id)
      if (body.expected !== undefined && !isDeepStrictEqual(body.expected, binding)) {
        throw terminalError('conflict', 'SSH 绑定已更改，请刷新后重新连接。', 409)
      }
      if (sessions.size + opening >= MAX_SESSIONS) {
        // Keep final output readable until the client closes or a new tab needs its slot.
        for (const [id, session] of sessions) {
          if (session.status !== 'running') { sessions.delete(id); break }
        }
        if (sessions.size + opening >= MAX_SESSIONS) throw terminalError('session-limit', 'SSH 终端数量已达到上限，请先关闭不用的终端。', 429)
      }
      opening++
      try {
        const password = binding.connection?.auth === 'password'
          ? await readWorkspacePassword(credentials, workspace.path, binding)
          : undefined
        signal.throwIfAborted()
        const session = await SshTerminalSession.open(binding, password, spawnProcess)
        if (signal.aborted) {
          await session.close()
          signal.throwIfAborted()
        }
        sessions.set(session.id, session)
        return session.snapshot()
      } finally {
        opening--
      }
    }
    fields(body, ['sessionId', ...(name === 'input' ? ['data', 'after'] : []), ...(name === 'read' ? ['after'] : [])])
    const session = sessions.get(sessionId(body.sessionId))
    if (!session && name === 'close') return { closed: true }
    if (!session) throw terminalError('session-not-found', 'SSH 终端不存在或已关闭。', 404)
    if (name === 'input') {
      const after = cursor(body.after)
      await session.write(body.data)
      return session.snapshot(after)
    }
    if (name === 'read') return session.snapshot(cursor(body.after))
    if (name === 'close') {
      await session.close()
      sessions.delete(session.id)
      return { closed: true }
    }
    throw terminalError('unknown-action', '不支持的 SSH 终端操作。')
  }

  for (const name of ['open', 'input', 'read', 'close']) {
    ctx.connection.fetch.register({
      path: `${BASE}/${name}`,
      methods: ['POST'],
      requestBody: 'streaming',
      async fetch(request) {
        const signal = AbortSignal.any([lifetime.signal, request.signal])
        try {
          checkOrigin(request)
          const body = await readJson(request, signal)
          return response(await endpoint(name, body, signal))
        } catch (error) {
          if (signal.aborted) return response({ error: 'cancelled', message: '操作已取消。' }, 499)
          if (Number.isInteger(error.statusCode)) return response({ error: error.code, message: error.message }, error.statusCode)
          return response({ error: 'terminal-failed', message: cleanDiagnostic(error) }, 502)
        }
      },
    })
  }
}

export { SshTerminalSession }
