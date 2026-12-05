import { createServer } from 'node:net'
import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateSshPassword } from './passwords.js'
import { randomUUID } from 'node:crypto'

const helperPath = fileURLToPath(new URL('./askpass-helper.cjs', import.meta.url))
const MAX_TOKEN_BYTES = 256
const SESSION_TIMEOUT_MS = 30_000

/**
 * Start one short-lived SSH_ASKPASS responder.
 *
 * The password is held in one process-memory Buffer and is delivered once over
 * a random local Unix socket or Windows named pipe after the helper proves the
 * matching nonce. It is never included in argv, NODE_OPTIONS or the child env.
 */
export async function createAskpassSession(password, { signal, executable = process.execPath } = {}) {
  validateSshPassword(password)
  if (typeof executable !== 'string' || executable.length === 0) throw new TypeError('SSH askpass requires a runtime executable')
  signal?.throwIfAborted()

  const directory = await mkdtemp(path.join(tmpdir(), 'dsh-ssh-askpass-'))
  const token = randomUUID()
  const socketPath = process.platform === 'win32'
    ? `\\\\.\\pipe\\dsh-ssh-askpass-${randomUUID()}`
    : path.join(directory, 'askpass.sock')
  let secret = Buffer.from(`${password}\n`, 'utf8')
  let disposed = false
  let claimed = false
  let server
  let timer
  let abortHandler
  const sockets = new Set()

  const dispose = async () => {
    if (disposed) return
    disposed = true
    if (timer !== undefined) clearTimeout(timer)
    if (abortHandler !== undefined) signal?.removeEventListener('abort', abortHandler)
    if (secret !== null) { secret.fill(0); secret = null }
    for (const socket of sockets) socket.destroy()
    sockets.clear()
    await new Promise(resolve => {
      if (!server || !server.listening) { resolve(); return }
      server.close(() => resolve())
    }).catch(() => {})
    await rm(directory, { recursive: true, force: true }).catch(() => {})
  }

  try {
    server = createServer(socket => {
      sockets.add(socket)
      let request = Buffer.alloc(0)
      let decided = false
      const discard = () => { socket.destroy() }
      socket.on('data', chunk => {
        if (decided || disposed) return
        request = Buffer.concat([request, Buffer.from(chunk)])
        if (request.length > MAX_TOKEN_BYTES) { decided = true; discard(); return }
        const end = request.indexOf(0x0a)
        if (end < 0) return
        decided = true
        const supplied = request.subarray(0, end).toString('utf8').replace(/\r$/, '')
        if (supplied !== token || claimed || secret === null) { discard(); return }
        claimed = true
        const answer = secret
        secret = null
        socket.once('close', () => answer.fill(0))
        socket.end(answer, () => {
          answer.fill(0)
          socket.destroy()
        })
      })
      socket.on('close', () => sockets.delete(socket))
      socket.on('error', () => sockets.delete(socket))
    })

    await new Promise((resolve, reject) => {
      const onError = error => { server.off('listening', onListening); reject(error) }
      const onListening = () => { server.off('error', onError); resolve() }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(socketPath)
    })
    if (process.platform !== 'win32') await chmod(directory, 0o700)
    timer = setTimeout(() => { void dispose() }, SESSION_TIMEOUT_MS)
    timer.unref()
    abortHandler = () => { void dispose() }
    signal?.addEventListener('abort', abortHandler, { once: true })
    signal?.throwIfAborted()

    const normalizedHelper = helperPath.replaceAll('\\', '/')
    return {
      env: {
        SSH_ASKPASS: executable,
        SSH_ASKPASS_REQUIRE: 'force',
        NODE_OPTIONS: `--require="${normalizedHelper}"`,
        ELECTRON_RUN_AS_NODE: '1',
        DISPLAY: process.env.DISPLAY || 'dsh-ssh-askpass',
        DSH_SSH_ASKPASS_SOCKET: socketPath,
        DSH_SSH_ASKPASS_TOKEN: token,
      },
      dispose,
    }
  } catch (error) {
    await dispose()
    throw error
  }
}

/** Build the child environment for one password-authenticated OpenSSH call. */
export function passwordSshEnvironment(session, base = process.env) {
  return { ...base, ...session.env }
}

export function passwordSshOptions(options) {
  const result = [...options]
  const batch = result.indexOf('BatchMode=yes')
  if (batch >= 0) result[batch] = 'BatchMode=no'
  result.push('-o', 'NumberOfPasswordPrompts=1', '-o', 'PreferredAuthentications=password')
  return result
}
