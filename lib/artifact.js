import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { constants, createReadStream } from 'node:fs'
import { lstat, mkdir, mkdtemp, open, opendir, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const MAX_ENTRIES = 8192
const MAX_BYTES = 128 * 1024 * 1024
const MAX_FILE = 32 * 1024 * 1024
const MAX_DEPTH = 48
const omitted = /^(?:\.git|\.svn|\.hg|node_modules|\.ssh|\.aws|\.gnupg|\.env.*|\.npmrc|\.netrc|id_(?:rsa|ecdsa|ed25519)(?:\.pub)?|.*\.(?:pem|p12|pfx|key))$/i
const hash = () => createHash('sha256')

function assertChild(root, candidate) {
  const rel = path.relative(root, candidate)
  if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new Error('部署来源必须是工作区内独立的产物子目录，例如 dist。')
  }
}

async function assertPhysical(filename) {
  if (path.relative(filename, await realpath(filename)) !== '') {
    throw new Error(`产物路径含符号链接或目录联接：${filename}`)
  }
}

// Hash exactly the bytes staged for tar. The depth-first scan shares one buffer.
async function hashRegular(filename, before, buffer, copy, mode, signal) {
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
  const handle = await open(filename, flags)
  try {
    const after = await handle.stat()
    if (!after.isFile() || after.nlink > 1 || before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size) {
      throw new Error(`产物在读取前已变化或包含硬链接：${filename}`)
    }
    await assertPhysical(filename)
    const digest = hash()
    const dest = copy ? await open(copy, 'wx', mode) : null
    try {
      let pos = 0
      while (pos < after.size) {
        signal?.throwIfAborted()
        const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, after.size - pos), pos)
        if (!bytesRead) throw new Error(`读取期间文件被截短：${filename}`)
        const chunk = buffer.subarray(0, bytesRead)
        digest.update(chunk)
        if (dest) await dest.writeFile(chunk, { signal })
        pos += bytesRead
      }
      if (dest && process.platform !== 'win32') await dest.chmod(mode)
    } finally {
      await dest?.close()
    }
    const end = await handle.stat()
    if (end.size !== after.size || end.mtimeMs !== after.mtimeMs || end.ctimeMs !== after.ctimeMs) {
      throw new Error(`产物在打包期间已变化：${filename}`)
    }
    return digest.digest('hex')
  } finally {
    await handle.close()
  }
}

async function scan(workspace, binding, stage, signal) {
  signal?.throwIfAborted()
  const root = await realpath(workspace)
  const source = path.resolve(root, binding.source)
  assertChild(root, source)
  await assertPhysical(source)
  if (!(await lstat(source)).isDirectory()) throw new Error(`构建产物应为目录：${binding.source}`)

  // Bind preview to the deployment target as well as file names, contents and modes.
  const digest = hash().update(JSON.stringify(['dsh-ssh-release-v2', root, binding]))
  const summary = { files: 0, bytes: 0, skipped: 0, sample: [] }
  const buffer = Buffer.allocUnsafe(256 * 1024)
  let visited = 0
  async function walk(relative, depth) {
    signal?.throwIfAborted()
    if (depth > MAX_DEPTH) throw new Error(`部署目录嵌套超过 ${MAX_DEPTH} 层`)
    const directory = path.join(source, relative)
    await assertPhysical(directory)
    const names = []
    for await (const entry of await opendir(directory)) {
      signal?.throwIfAborted()
      if (++visited > MAX_ENTRIES) throw new Error(`部署目录超过 ${MAX_ENTRIES} 个条目`)
      names.push(entry.name)
    }
    for (const name of names.sort()) {
      signal?.throwIfAborted()
      const rel = relative ? `${relative}/${name}` : name
      if (omitted.test(name)) { summary.skipped++; continue }
      if (Buffer.byteLength(name) > 255 || Buffer.byteLength(`./${rel}`) > 4096) {
        throw new Error(`产物路径超过 Linux 文件名或归档路径长度限制：${rel}`)
      }
      if (/[\\:\x00-\x1f\x7f]/.test(name)) throw new Error(`归档路径含不支持的字符：${JSON.stringify(rel)}`)
      const filename = path.join(source, rel)
      const info = await lstat(filename)
      if (info.isDirectory()) {
        digest.update(JSON.stringify(['d', rel]))
        if (stage) await mkdir(path.join(stage, rel), { mode: 0o755 })
        await walk(rel, depth + 1)
        continue
      }
      if (!info.isFile()) throw new Error(`产物只接受普通文件和目录，发现链接或特殊文件：${rel}`)
      summary.bytes += info.size
      if (info.size > MAX_FILE || summary.bytes > MAX_BYTES) throw new Error('产物超过限制（单文件 32 MiB，总计 128 MiB）')
      const mode = info.mode & 0o111 ? 0o755 : 0o644
      const fileHash = await hashRegular(filename, info, buffer, stage && path.join(stage, rel), mode, signal)
      digest.update(JSON.stringify(['f', rel, mode, fileHash]))
      summary.files++
      if (summary.sample.length < 12) summary.sample.push(rel)
    }
  }
  await walk('', 0)
  if (!summary.files) throw new Error(`没有可发布的普通文件。请先构建 ${binding.source}。`)
  return { ...summary, digest: digest.digest('hex') }
}

export function previewArtifact(workspace, binding, signal) {
  return scan(workspace, binding, null, signal)
}

// Stage immutable copies before invoking the platform tar. Keep the archive private
// and owned by this call, including while SSH is reading it or cancellation settles.
export async function withArtifact(workspace, binding, expected, signal, publish) {
  if (!/^[a-f0-9]{64}$/.test(expected ?? '')) throw new Error('发布需要 ssh_deploy preview 返回的 digest。')
  signal?.throwIfAborted()
  const temp = await mkdtemp(path.join(tmpdir(), 'dsh-ssh-publish-'))
  try {
    const stage = path.join(temp, 'files')
    await mkdir(stage, { mode: 0o700 })
    const summary = await scan(workspace, binding, stage, signal)
    if (summary.digest !== expected) throw new Error('目标或产物与预览不一致，请重新运行 ssh_deploy preview。')
    const archive = path.join(temp, 'release.tar')
    const env = { ...process.env, COPYFILE_DISABLE: '1' }
    delete env.TAR_OPTIONS
    try {
      await exec('tar', ['-cf', archive, '-C', stage, '.'], { cwd: temp, env, signal, timeout: 60000, windowsHide: true })
    } catch (err) {
      if (err.code === 'ENOENT') throw new Error('DSH 主机需要在 PATH 中提供 tar 才能发布。')
      throw err
    }
    const archiveHash = hash()
    for await (const chunk of createReadStream(archive, { signal })) archiveHash.update(chunk)
    signal?.throwIfAborted()
    return await publish({ path: archive, archiveSha256: archiveHash.digest('hex'), archiveBytes: (await stat(archive)).size, ...summary })
  } finally {
    // A cleanup error must not turn a successful remote switch into a failed deploy.
    try { await rm(temp, { recursive: true, force: true, maxRetries: 3 }) }
    catch (error) { process.emitWarning(`SSH deployment cleanup failed (${error.code}): ${temp}`) }
  }
}
