import { createHash } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'

const MAX_PASSWORD_BYTES = 1022
const OWNER = 'dsh-ssh'

function passwordEndpoint(binding) {
  const connection = binding?.connection
  if (!connection || connection.auth === undefined || connection.auth === 'key') return undefined
  if (connection.auth !== 'password') throw new TypeError('unsupported SSH authentication mode')
  if (typeof binding.host !== 'string' || !binding.host || typeof connection.user !== 'string' || !connection.user) {
    throw new TypeError('password authentication requires a host and SSH username')
  }
  const port = connection.port ?? 22
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new TypeError('password authentication requires a valid SSH port')
  if (Object.hasOwn(connection, 'identityFile')) throw new TypeError('password authentication cannot include identityFile')
  return {
    host: binding.host.toLowerCase(),
    port,
    user: connection.user,
    auth: 'password',
  }
}

async function passwordKey(workspace, binding) {
  const endpoint = passwordEndpoint(binding)
  if (endpoint === undefined) return undefined
  if (typeof workspace !== 'string' || !workspace.trim()) throw new TypeError('password credentials require a workspace path')
  const canonical = await realpath(path.resolve(workspace))
  const id = createHash('sha256').update(JSON.stringify({ workspace: canonical, endpoint })).digest('hex')
  // CredentialProvider accepts the same <scope>/<id> string that credentialKey
  // brands. Keeping the hash opaque prevents workspace paths and endpoints from
  // appearing in credential listings.
  return `${OWNER}/password-${id}`
}

export function validateSshPassword(password) {
  if (typeof password !== 'string' || password.length === 0) throw new TypeError('SSH password must be a non-empty string')
  if (/[\u0000\r\n]/.test(password)) throw new TypeError('SSH password cannot contain NUL, CR or LF')
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) throw new RangeError(`SSH password exceeds ${MAX_PASSWORD_BYTES} UTF-8 bytes`)
  return password
}

function assertPassword(password) {
  validateSshPassword(password)
}

export function isPasswordBinding(binding) {
  return binding?.connection?.auth === 'password'
}

export function samePasswordEndpoint(left, right) {
  const first = passwordEndpoint(left)
  const second = passwordEndpoint(right)
  return first !== undefined && second !== undefined && isDeepStrictEqual(first, second)
}

function recordPassword(record) {
  if (record?.kind !== 'api-key' || typeof record.key !== 'string' || record.key.length === 0) return undefined
  return record.key
}

/**
 * Read a password only for the exact workspace and direct password endpoint.
 * Key-auth bindings and missing credential providers resolve as undefined.
 */
export async function readWorkspacePassword(credentials, workspace, binding) {
  const key = await passwordKey(workspace, binding)
  if (key === undefined || credentials?.readRecord === undefined) return undefined
  const record = await credentials.readRecord(key)
  return recordPassword(record)
}

/**
 * Save a password in the DSH record store under the workspace/endpoint scope.
 * The returned value is deliberately only a presence boolean.
 */
export async function saveWorkspacePassword(credentials, workspace, binding, password) {
  assertPassword(password)
  const key = await passwordKey(workspace, binding)
  if (key === undefined) throw new TypeError('password credentials require a direct password binding')
  if (credentials?.modifyRecord === undefined) throw new Error('DSH credentials service is unavailable')
  const record = await credentials.modifyRecord(key, async current => {
    if (current !== undefined && current.kind !== 'api-key') throw new Error('credential record is owned by another credential kind')
    return { kind: 'api-key', key: password }
  })
  if (recordPassword(record) !== password) throw new Error('DSH credentials store did not retain the password')
  return true
}

/** Remove the exact workspace/endpoint password record, if one exists. */
export async function deleteWorkspacePassword(credentials, workspace, binding) {
  const key = await passwordKey(workspace, binding)
  if (key === undefined || credentials?.deleteRecord === undefined) return false
  await credentials.deleteRecord(key)
  return true
}

/** Stable opaque key helper for tests and credential-store diagnostics. */
export async function workspacePasswordKey(workspace, binding) {
  return passwordKey(workspace, binding)
}

export const PASSWORD_MAX_BYTES = MAX_PASSWORD_BYTES
