import { createHash, randomUUID } from 'node:crypto'
import { link, lstat, mkdir, readFile, readdir, realpath, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isIP } from 'node:net'
import { isDeepStrictEqual } from 'node:util'
import path from 'node:path'

const control = /[\x00-\x1f\x7f]/u

export function dataDirectory() {
  const dir = process.env.DSH_SSH_DATA_DIR ?? path.join(homedir(), '.dsh-ssh')
  if (!path.isAbsolute(dir)) throw new Error('DSH_SSH_DATA_DIR must be an absolute path')
  return path.resolve(dir)
}

function directHost(host) {
  if (typeof host !== 'string' || host.length > 253 || control.test(host)) throw new Error('Expected an SSH hostname or IP address')
  const bare = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host
  if (!bare.includes('%') && isIP(bare) === 6) return new URL(`http://[${bare}]`).hostname.slice(1, -1)
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(host)) throw new Error('Expected a single SSH hostname or IP address')
  return host.toLowerCase()
}

function directConnection(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['port', 'user', 'identityFile', 'auth'].includes(key))) {
    throw new Error('connection accepts only port, user, identityFile and auth')
  }
  const { port = 22, user, identityFile, auth = 'key' } = value
  if (!['key', 'password'].includes(auth)) throw new Error('auth must be key or password')
  if (auth === 'password' && (!user || identityFile !== undefined)) throw new Error('Password authentication requires a username and cannot use an identity file')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('port must be an integer from 1 to 65535')
  const connection = { port }
  if (auth === 'password') connection.auth = 'password'
  if (user !== undefined) {
    if (typeof user !== 'string' || control.test(user) || !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,63}$/.test(user)) throw new Error('Invalid SSH username')
    connection.user = user
  }
  if (identityFile !== undefined) {
    if (typeof identityFile !== 'string' || !identityFile || identityFile.length > 4096 || control.test(identityFile) || /[%$]/.test(identityFile)) {
      throw new Error('identityFile must be a local key file path without SSH expansion tokens')
    }
    const homeRelative = identityFile.startsWith('~/') || (process.platform === 'win32' && identityFile.startsWith('~\\'))
    const filename = homeRelative ? path.join(homedir(), identityFile.slice(2)) : identityFile
    const absolute = process.platform === 'win32' ? /^[a-zA-Z]:[\\/]/.test(filename) : path.isAbsolute(filename)
    if (!absolute) throw new Error('identityFile must be an absolute local path or a path starting with ~/')
    connection.identityFile = path.normalize(filename)
  }
  return connection
}

export function validateBinding(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a binding object')
  const { mode, host, remoteRoot, source, service } = value
  if (mode !== 'deploy' && mode !== 'remote') throw new Error('mode must be deploy or remote')
  const direct = value.connection !== undefined
  if (!direct && (typeof host !== 'string' || control.test(host) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,252}$/.test(host))) {
    throw new Error('host must be an OpenSSH host alias, e.g. prod-web')
  }
  if (typeof remoteRoot !== 'string' || !remoteRoot.startsWith('/') || control.test(remoteRoot) ||
      remoteRoot.includes('\\') || remoteRoot.split('/').includes('..')) {
    throw new Error('remoteRoot must be an absolute POSIX path without .., backslashes or control characters')
  }
  const normalizedRoot = path.posix.normalize(remoteRoot).replace(/\/$/, '') || '/'
  if (mode === 'deploy' && normalizedRoot === '/') throw new Error('deploy requires a remoteRoot below /')
  const binding = { mode, host: direct ? directHost(host) : host, remoteRoot: normalizedRoot }
  if (direct) binding.connection = directConnection(value.connection)
  if (mode === 'deploy') {
    if (typeof source !== 'string' || !source.trim() || control.test(source) || path.win32.isAbsolute(source) ||
        /^[a-zA-Z]:/.test(source) || source.split(/[\\/]/).includes('..')) {
      throw new Error('source must be a relative build directory inside the workspace')
    }
    binding.source = path.posix.normalize(source.replaceAll('\\', '/')).replace(/\/$/, '')
    if (binding.source === '.' || /^[a-zA-Z]:/.test(binding.source)) {
      throw new Error('source must name a build directory below the workspace')
    }
  } else if (Object.hasOwn(value, 'source')) {
    throw new Error('remote mode does not accept source')
  }
  if (service !== undefined) {
    if (typeof service !== 'string' || control.test(service) || !/^[a-zA-Z0-9_][a-zA-Z0-9_@.:-]*$/.test(service)) {
      throw new Error('service must name a systemd user service, e.g. web.service')
    }
    binding.service = service.endsWith('.service') ? service : `${service}.service`
    if (binding.service.length > 255) throw new Error('service name exceeds 255 bytes')
  }
  return binding
}

async function location(workspace) {
  if (typeof workspace !== 'string' || !workspace.trim()) throw new Error('Expected an existing workspace directory')
  const canonical = await realpath(path.resolve(workspace))
  if (!(await stat(canonical)).isDirectory()) throw new Error('Workspace must be an existing directory')
  const key = createHash('sha256').update(canonical).digest('hex')
  return { canonical, file: path.join(dataDirectory(), 'bindings', `${key}.json`) }
}

async function readBinding({ canonical, file }) {
  let json
  try {
    json = await readFile(file, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
  const record = JSON.parse(json)
  if (record?.workspace !== canonical) throw new Error('Stored binding workspace does not match the requested workspace')
  return validateBinding(record.binding)
}

export async function getBinding(workspace) {
  return readBinding(await location(workspace))
}

async function checkCliReplacement(loc, fromCli) {
  if (fromCli && (await readBinding(loc))?.connection?.auth === 'password') {
    throw new Error('请在 DSH 的「SSH 工作区」编辑或解除密码绑定，以便同时更新这份绑定的登录凭据。')
  }
}

export async function bindWorkspace(workspace, value, { replace = false, fromCli = false } = {}) {
  const binding = validateBinding(value)
  const loc = await location(workspace)
  if (replace) await checkCliReplacement(loc, fromCli)
  await mkdir(path.dirname(loc.file), { recursive: true, mode: 0o700 })
  const temp = path.join(path.dirname(loc.file), `.${randomUUID()}.tmp`)
  const record = JSON.stringify({ workspace: loc.canonical, binding }, null, 2) + '\n'
  try {
    await writeFile(temp, record, { flag: 'wx', mode: 0o600 })
    if (replace) {
      await rename(temp, loc.file)
    } else {
      try {
        // Publish a complete file without clobbering a concurrent first binding.
        await link(temp, loc.file)
      } catch (err) {
        if (err.code !== 'EEXIST') throw err
        const existing = await readBinding(loc)
        if (JSON.stringify(existing) !== JSON.stringify(binding)) {
          throw new Error('Workspace already has a different binding. Use --replace to change it.')
        }
      }
    }
    return binding
  } finally {
    try { await unlink(temp) } catch (err) { if (err.code !== 'ENOENT') throw err }
  }
}

async function storedLocation(workspace) {
  if (typeof workspace !== 'string' || !workspace.trim()) throw new Error('Expected a workspace path')
  const canonical = path.resolve(workspace)
  const key = createHash('sha256').update(canonical).digest('hex')
  return { canonical, file: path.join(dataDirectory(), 'bindings', `${key}.json`) }
}

async function readStoredBindingAt(locationInfo) {
  let json
  try {
    json = await readFile(locationInfo.file, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
  const record = JSON.parse(json)
  if (record?.workspace !== locationInfo.canonical) throw new Error('Stored binding workspace does not match the requested workspace')
  return { workspace: locationInfo.canonical, binding: validateBinding(record.binding) }
}

export async function readStoredBinding(workspace) {
  return readStoredBindingAt(await storedLocation(workspace))
}

export async function forgetWorkspace(workspace, expected) {
  const locationInfo = await storedLocation(workspace)
  const stored = await readStoredBindingAt(locationInfo)
  if (!stored) return null
  if (expected !== undefined && !isDeepStrictEqual(stored, expected)) {
    throw new Error('Stored binding changed while it was being removed')
  }
  try { await unlink(locationInfo.file) } catch (err) { if (err.code !== 'ENOENT') throw err }
  return stored
}

export async function unbindWorkspace(workspace, { fromCli = false } = {}) {
  const locationInfo = await location(workspace)
  await checkCliReplacement(locationInfo, fromCli)
  const { file } = locationInfo
  try { await unlink(file) } catch (err) { if (err.code !== 'ENOENT') throw err }
}

export async function prepareRemoteAnchor(name) {
  if (typeof name !== 'string' || control.test(name) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(name) ||
      name.endsWith('.') || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
    throw new Error('name must be a portable directory name (1–80 letters, digits, dots, underscores or hyphens)')
  }
  const parent = path.join(dataDirectory(), 'workspaces')
  const anchor = path.join(parent, name)
  await mkdir(parent, { recursive: true, mode: 0o700 })
  try {
    await mkdir(anchor, { mode: 0o700 })
  } catch (err) {
    if (err.code !== 'EEXIST') throw err
  }
  // Never adopt a linked directory or an unrelated local project as an empty anchor.
  if (!(await lstat(anchor)).isDirectory() || (await readdir(anchor)).length) {
    throw new Error('The requested anchor must be an empty local directory')
  }
  return realpath(anchor)
}

export async function bindRemoteAnchor(name, value, options) {
  const binding = validateBinding({ ...value, mode: 'remote' })
  const anchor = await prepareRemoteAnchor(name)
  await bindWorkspace(anchor, binding, options)
  return anchor
}
