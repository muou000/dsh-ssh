import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, readFile } from 'node:fs/promises'
import { isAbsolute, join, posix } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { validateBinding } from './binding.js'
import { sshConnectionArgs } from './host-trust.js'
import { createAskpassSession, passwordSshEnvironment, passwordSshOptions } from './askpass.js'

const archiveLimit = 192 * 1024 * 1024
const sshOptions = [
  '-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
  '-o', 'ConnectTimeout=10', '-o', 'ConnectionAttempts=1',
  '-o', 'ServerAliveInterval=10', '-o', 'ServerAliveCountMax=2',
  '-o', 'ClearAllForwardings=yes', '-o', 'ForwardAgent=no', '-o', 'ForwardX11=no',
  '-o', 'PermitLocalCommand=no', '-o', 'RemoteCommand=none',
  '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'UpdateHostKeys=no',
]

function operation(binding, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected an operation object')
  const { action, path, lines, offset } = input
  const browse = action === 'list' || action === 'read'
  if (!browse && action !== 'logs' && action !== 'restart') throw new Error('Unknown remote action')
  const allowed = new Set(['action', ...(browse ? ['path'] : []), ...(action !== 'restart' ? ['lines'] : [])])
  if (browse) allowed.add('offset')
  if (Object.keys(input).some(key => input[key] !== undefined && !allowed.has(key))) throw new Error('Unexpected operation parameter')
  if (offset !== undefined && (!Number.isSafeInteger(offset) || offset < 0)) throw new Error('offset must be a non-negative safe integer')
  if (lines !== undefined && (!Number.isInteger(lines) || lines < 1 || lines > 200)) throw new Error('lines must be 1..200')
  if (!browse) {
    if (!binding.service) throw new Error('Operation requires a bound systemd user service')
    return { action, lines }
  }
  const target = path ?? (action === 'list' ? '.' : undefined)
  if (typeof target !== 'string' || !target || /[\x00-\x1f\x7f]/u.test(target) || Buffer.byteLength(target) > 4096 || target.split('/').includes('..')) {
    throw new Error('Expected a path within the binding root')
  }
  const relative = posix.relative(binding.remoteRoot, posix.resolve(binding.remoteRoot, target))
  if (relative === '..' || relative.startsWith('../')) throw new Error('Path outside binding root')
  return { action, path: target, lines, offset }
}

async function artifactHeader(artifact, signal) {
  if (!artifact || typeof artifact.path !== 'string' || !isAbsolute(artifact.path)) throw new Error('Expected an absolute archive path')
  const info = await lstat(artifact.path)
  if (!info.isFile() || info.size <= 0 || info.size > archiveLimit) throw new Error('Invalid archive size or file type')
  if (artifact.archiveBytes !== undefined && artifact.archiveBytes !== info.size) throw new Error('Archive size changed')
  let digest = artifact.archiveSha256
  if (digest === undefined) {
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(artifact.path, { signal })) hash.update(chunk)
    digest = hash.digest('hex')
  }
  if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) throw new Error('Invalid archive SHA-256')
  return { action: 'publish', archiveBytes: info.size, archiveSha256: digest }
}

const redact = (message, password) => typeof password === 'string' && password.length > 0
  ? message.split(password).join('[redacted]') : message

// Injecting a child-process factory lets transport tests exercise framing,
// disconnects, exit status and cancellation without a machine or credentials.
export function createRemoteClient(spawnProcess = spawn) {
  async function exchange(binding, request, signal, archivePath, password) {
    signal?.throwIfAborted()
    const passwordAuth = binding.connection?.auth === 'password'
    if (passwordAuth && (typeof password !== 'string' || password.length === 0)) {
      throw Object.assign(new Error('password authentication requires a one-time password'), { code: 'password-required' })
    }
    if (!passwordAuth && password !== undefined) {
      throw Object.assign(new Error('a password is allowed only for a password-authenticated binding'), { code: 'password-not-allowed' })
    }
    const worker = await readFile(new URL('./remote.py', import.meta.url), { signal })
    const { host, mode, remoteRoot, service } = binding
    const header = Buffer.from(JSON.stringify({ ...request, binding: { mode, remoteRoot, service } }) + '\n')
    if (header.length > 32768) throw new Error('SSH request exceeds 32 KiB after JSON encoding')
    // Only this byte count reaches the remote shell. User paths, service names
    // and tar data share the framed binary stdin stream, never a command line.
    const bootstrap = `exec python3 -I -B -c 'import sys;exec(compile(sys.stdin.buffer.read(${worker.length}),"<dsh-ssh>","exec"))'`
    const connectionArgs = await sshConnectionArgs(binding)
    let askpass
    if (passwordAuth) askpass = await createAskpassSession(password, { signal })
    const commandOptions = passwordAuth ? passwordSshOptions(sshOptions) : sshOptions
    const childOptions = {
      // Windows searches the child cwd for an executable before PATH.
      cwd: process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32') : '/',
      stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, shell: false,
      ...(askpass === undefined ? {} : { env: passwordSshEnvironment(askpass, process.env) }),
    }
    let child
    try {
      signal?.throwIfAborted()
      child = spawnProcess('ssh', [...commandOptions, ...connectionArgs, '--', host, bootstrap], childOptions)
    } catch (error) {
      await askpass?.dispose()
      throw error
    }
    const stdout = [], stderr = []
    let failure
    function stop(error) {
      if (failure) return
      failure = error
      child.kill('SIGKILL')
    }
    function collect(stream, chunks, limit) {
      let size = 0
      stream.on('error', stop)
      stream.on('data', chunk => {
        size += chunk.length
        if (size <= limit) chunks.push(chunk)
        else stop(new Error('SSH output exceeded limit'))
      })
    }
    collect(child.stdout, stdout, 512 * 1024)
    collect(child.stderr, stderr, 16 * 1024)
    const onAbort = () => stop(signal.reason ?? new Error('Operation aborted'))
    const timeout = setTimeout(() => stop(new Error('SSH operation timed out')), archivePath ? 180000 : 40000)
    timeout.unref()
    const closed = new Promise(resolve => {
      child.once('error', err => {
        failure ??= err.code === 'ENOENT'
          ? new Error('本机找不到 ssh。请安装 OpenSSH Client（Windows 可选功能中的 OpenSSH 客户端），并确保 DSH 的 PATH 包含它。', { cause: err })
          : err
      })
      child.once('close', (code, sig) => resolve({ code, sig }))
    })
    signal?.addEventListener('abort', onAbort, { once: true })
    if (signal?.aborted) onAbort()
    async function* input() {
      yield worker
      yield header
      if (archivePath) yield* createReadStream(archivePath, { signal })
    }
    let sendError
    try {
      const sent = pipeline(input(), child.stdin).catch(error => {
        sendError = error
        // Preserve the SSH diagnostic when the peer closed its side first.
        if (!['EPIPE', 'ERR_STREAM_PREMATURE_CLOSE', 'ERR_STREAM_DESTROYED'].includes(error.code)) stop(error)
      })
      const [{ code, sig }] = await Promise.all([closed, sent])
      if (failure) throw failure
      if (code !== 0) {
        const rawError = redact(Buffer.concat(stderr).toString('utf8'), password)
        const message = rawError.trim().replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ' ').slice(0, 2048)
        if (passwordAuth && code === 255) throw new Error('SSH 密码连接失败，请核对主机指纹、用户名、密码，以及服务器是否允许该账号使用密码登录。')
        if (code === 127) throw new Error(`远端未能启动 python3。请在绑定服务器安装 Python 3.8+，确保 SSH 非交互会话的 PATH 可找到 python3。${message}`)
        throw new Error(`SSH operation failed (${code ?? sig ?? 'unknown'}): ${message || 'no diagnostic'}`)
      }
      if (sendError) throw sendError
      const result = JSON.parse(Buffer.concat(stdout).toString('utf8'))
      if (!result || Array.isArray(result) || typeof result !== 'object') throw new Error('Invalid remote response')
      return result
    } finally {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', onAbort)
      await askpass?.dispose()
    }
  }
  return {
    async execRemote(binding, { command, stdin = '', timeoutSeconds = 15 }, { signal, password } = {}) {
      binding = validateBinding(binding)
      if (!binding.allowExec) throw new Error('Remote execution is disabled')
      if (typeof command !== 'string' || !command.trim() || command.includes('\0')) throw new Error('Invalid command')
      if (typeof stdin !== 'string') throw new Error('Invalid stdin')
      if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > 20) throw new Error('timeoutSeconds must be 1..20')
      return exchange(binding, { action: 'exec', command, stdin, timeoutSeconds }, signal, undefined, password)
    },
    async inspectRemote(binding, { signal, password } = {}) {
      return exchange(validateBinding(binding), { action: 'inspect' }, signal, undefined, password)
    },
    async publishRemote(binding, artifact, { signal, password } = {}) {
      binding = validateBinding(binding)
      if (binding.mode !== 'deploy' || binding.remoteRoot === '/') throw new Error('Publish requires a deployment binding')
      signal?.throwIfAborted()
      return exchange(binding, await artifactHeader(artifact, signal), signal, artifact.path, password)
    },
    async operateRemote(binding, input, { signal, password } = {}) {
      binding = validateBinding(binding)
      return exchange(binding, operation(binding, input), signal, undefined, password)
    },
  }
}

export const { execRemote, inspectRemote, publishRemote, operateRemote } = createRemoteClient()
