import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { link, mkdir, mkdtemp, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { promisify } from 'node:util'
import { dataDirectory, validateBinding } from './binding.js'

// ssh-keyscan only obtains a candidate. The owner must compare this fingerprint
// with an independent, authenticated source before granting the first pin.
const execute = promisify(execFile)
const challengeLifetime = 5 * 60 * 1000
const hostAlgorithms = ['ssh-ed25519', 'ecdsa-sha2-nistp256', 'ecdsa-sha2-nistp384', 'ecdsa-sha2-nistp521', 'ssh-rsa']

function fail(code, statusCode, message) {
  return Object.assign(new Error(message), { code, statusCode })
}

function changed() {
  return fail('host-key-changed', 409, '服务器提供的主机密钥与刚才展示或已保存的指纹不同。请向管理员核实。')
}

function endpoint(binding) {
  const { host, connection: { port } } = binding
  const address = port === 22 ? host : `[${host}]:${port}`
  const id = createHash('sha256').update(JSON.stringify([host, port])).digest('hex')
  return { host, port, address, file: path.join(dataDirectory(), 'known-hosts', `${id}.known_hosts`) }
}

function parseKey(algorithm, encoded) {
  if (!hostAlgorithms.includes(algorithm) || !encoded || encoded.length > 16384 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)) return null
  const blob = Buffer.from(encoded, 'base64')
  if (blob.toString('base64') !== encoded || blob.length <= 4 + algorithm.length || blob.readUInt32BE(0) !== algorithm.length ||
      blob.subarray(4, 4 + algorithm.length).toString() !== algorithm) return null
  return { algorithm, encoded, fingerprint: `SHA256:${createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')}` }
}

function parseScan(text, target) {
  const keys = new Map()
  for (const row of text.split(/\r?\n/)) {
    const line = row.trim()
    if (!line || line.startsWith('#')) continue
    const [address, algorithm, encoded, extra] = line.split(/\s+/)
    const key = !extra && address.toLowerCase() === target.address && parseKey(algorithm, encoded)
    if (!key) throw fail('invalid-scan', 502, '收到无效的 SSH 主机公钥。')
    if (keys.has(algorithm) && keys.get(algorithm).fingerprint !== key.fingerprint) throw changed()
    keys.set(algorithm, key)
  }
  if (!keys.size) throw fail('scan-failed', 502, '服务器没有返回支持的 SSH 主机公钥。请检查主机和端口。')
  return keys
}

const captureHelper = fileURLToPath(new URL('./probe-host-key.cjs', import.meta.url))
const signatureAlgorithms = algorithm => algorithm === 'ssh-rsa' ? 'rsa-sha2-512,rsa-sha2-256' : algorithm

function commandPath(file) {
  // Quoting for OpenSSH's KnownHostsCommand argv parser and percent expansion.
  if (/["\x00-\x1f]/.test(file)) throw fail('scan-failed', 500, '探测程序路径中含有不支持的字符。')
  return `"${file.replaceAll('\\', '/').replaceAll('%', '%%')}"`
}

async function scanWithClient(run, target, options, algorithm) {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-ssh-hostkey-'))
  try {
    const file = path.join(dir, 'key')
    const capture = [process.execPath, captureHelper, file].map(commandPath).join(' ')
    const algorithms = algorithm ? signatureAlgorithms(algorithm) : hostAlgorithms.map(signatureAlgorithms).join(',')
    const args = ['-nNT', '-F', 'none', '-o', 'ConnectTimeout=5', '-o', 'ConnectionAttempts=1',
      '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=none', '-o', 'GlobalKnownHostsFile=none',
      '-o', 'VerifyHostKeyDNS=no', '-o', 'CheckHostIP=no', '-o', 'UpdateHostKeys=no',
      '-o', 'BatchMode=yes', '-o', 'IdentityAgent=none', '-o', 'PreferredAuthentications=none',
      '-o', 'ControlPath=none', '-o', 'ClearAllForwardings=yes', '-o', `HostKeyAlgorithms=${algorithms}`,
      '-o', `KnownHostsCommand=${capture} %I %t %K`, '-p', String(target.port), '--', target.host]
    // The helper captures the offered public key and supplies no trust entries.
    // A normal probe therefore exits 255 during strict verification, before userauth.
    try {
      await run('ssh', args, { ...options, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '', SSH_ASKPASS_REQUIRE: 'never' } })
      throw new Error('unexpected successful probe')
    } catch (error) {
      options.signal?.throwIfAborted()
      if (error.code !== 255 || error.killed || error.signal) throw error
    }
    const offered = await readFile(file, { encoding: 'utf8', signal: options.signal })
    return `${target.address} ${offered}\n`
  } catch {
    options.signal?.throwIfAborted()
    throw fail('incompatible-keyscan', 502, 'Windows 主机公钥探测未能完成 SSH 密钥交换。请确认本机 OpenSSH 客户端为最新版本后重试。')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export function createHostScanner({ run = execute, platform = process.platform } = {}) {
  return async (target, { signal, algorithm } = {}) => {
    signal?.throwIfAborted()
    const options = { cwd: platform === 'win32' ? path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32') : '/',
      shell: false, windowsHide: true, timeout: 15000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024, signal }
    const args = ['-T', '5', '-p', String(target.port), '-t', 'ed25519,ecdsa,rsa', '--', target.host]
    try {
      const { stdout, stderr } = await run('ssh-keyscan', args, options)
      signal?.throwIfAborted()
      if (platform === 'win32' && !stdout.split(/\r?\n/).some(line => line.trim() && !line.trim().startsWith('#')) && /unsupported KEX method/i.test(stderr)) {
        return scanWithClient(run, target, options, algorithm)
      }
      return stdout
    } catch (error) {
      signal?.throwIfAborted()
      const diagnostic = `${error.stderr || ''}\n${error.stdout || ''}`
      if (platform === 'win32' && !error.killed && !error.signal && (error.code === 'ENOENT' || /unsupported KEX method/i.test(diagnostic))) {
        return scanWithClient(run, target, options, algorithm)
      }
      if (error.code === 'ENOENT') throw fail('keyscan-unavailable', 503, '找不到 ssh-keyscan，请安装 OpenSSH 客户端。')
      throw fail('scan-failed', 502, '无法读取 SSH 主机公钥。请检查服务器地址、端口和网络，并确认服务器提供 Ed25519、ECDSA 或 RSA 主机密钥。')
    }
  }
}

const scanHost = createHostScanner()

async function readPin(target) {
  let text
  try { text = await readFile(target.file, 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
  let keys
  try { keys = parseScan(text, target) } catch { throw fail('invalid-pin', 409, '已保存的 SSH 主机公钥文件无效。请在本机核查。') }
  if (keys.size !== 1 || text.trim().split(/\r?\n/).length !== 1) throw fail('invalid-pin', 409, '已保存的 SSH 主机公钥文件无效。请在本机核查。')
  return keys.values().next().value
}

async function savePin(target, key) {
  const dir = path.dirname(target.file)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const temp = path.join(dir, `.${randomUUID()}.tmp`)
  try {
    await writeFile(temp, `${target.address} ${key.algorithm} ${key.encoded}\n`, { flag: 'wx', mode: 0o600 })
    try {
      // Atomic create-if-absent across confirmation requests and Host processes.
      await link(temp, target.file)
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      if ((await readPin(target))?.fingerprint !== key.fingerprint) throw changed()
    }
  } finally {
    await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}

function view(target, key, status) {
  return { status, host: target.host, port: target.port, algorithm: key.algorithm, fingerprint: key.fingerprint }
}

export function createHostTrust({ scan = scanHost, now = Date.now } = {}) {
  const pending = new Map()
  async function scanned(target, options) {
    options.signal?.throwIfAborted()
    const text = await scan(target, options)
    options.signal?.throwIfAborted()
    return parseScan(text, target)
  }
  return {
    async probeHost(value, options = {}) {
      const binding = validateBinding(value)
      if (!binding.connection) return { status: 'system', host: binding.host }
      const target = endpoint(binding)
      const pin = await readPin(target)
      const keys = await scanned(target, { ...options, algorithm: pin?.algorithm })
      if (pin) {
        if (keys.get(pin.algorithm)?.fingerprint !== pin.fingerprint) throw changed()
        return view(target, pin, 'trusted')
      }
      const key = keys.get(hostAlgorithms.find(algorithm => keys.has(algorithm)))
      const challenge = randomUUID()
      const time = now()
      for (const [id, entry] of pending) if (entry.expires <= time) pending.delete(id)
      if (pending.size >= 128) pending.delete(pending.keys().next().value)
      pending.set(challenge, { binding: JSON.stringify(binding), key, expires: time + challengeLifetime })
      return { ...view(target, key, 'needs-trust'), challenge }
    },
    async trustHost(value, { challenge, fingerprint } = {}, options = {}) {
      const binding = validateBinding(value)
      const entry = pending.get(challenge)
      pending.delete(challenge)
      if (!entry || entry.expires <= now()) throw fail('probe-expired', 409, '本次指纹确认已失效，请重新获取指纹。')
      if (!binding.connection || JSON.stringify(binding) !== entry.binding || fingerprint !== entry.key.fingerprint) {
        throw fail('probe-mismatch', 409, '连接参数或指纹与本次显示的内容不同，请重新获取指纹。')
      }
      const target = endpoint(binding)
      const keys = await scanned(target, { ...options, algorithm: entry.key.algorithm })
      if (keys.get(entry.key.algorithm)?.fingerprint !== fingerprint) throw changed()
      await savePin(target, entry.key)
      return view(target, entry.key, 'trusted')
    },
  }
}

export const { probeHost, trustHost } = createHostTrust()

// Alias bindings follow the existing OpenSSH configuration and known_hosts.
// For direct connections, the explicit pin is the sole source of host trust.
export async function sshConnectionArgs(binding) {
  if (!binding.connection) return []
  const target = endpoint(binding)
  const pin = await readPin(target)
  if (!pin) throw fail('host-not-trusted', 409, '请先在 SSH 工作区面板获取并确认此主机和端口的指纹。')
  const file = process.platform === 'win32' ? target.file.replaceAll('\\', '/') : target.file
  if (/[\x00-\x1f\x7f"\\%$]/.test(file)) throw fail('invalid-pin-path', 400, '本地信任目录路径包含 OpenSSH 配置语法字符。请使用普通的绝对目录。')
  const algorithms = signatureAlgorithms(pin.algorithm)
  const args = ['-F', 'none', '-p', String(target.port), '-o', `UserKnownHostsFile="${file}"`,
    '-o', 'GlobalKnownHostsFile=none', '-o', 'VerifyHostKeyDNS=no', '-o', `HostKeyAlgorithms=${algorithms}`]
  const { user, identityFile } = binding.connection
  if (user) args.push('-l', user)
  if (identityFile) {
    const info = await stat(identityFile).catch(() => null)
    if (!info?.isFile()) throw fail('identity-unavailable', 400, '指定的本机私钥文件不可用。')
    args.push('-o', 'IdentitiesOnly=yes', '-i', identityFile)
  }
  return args
}
