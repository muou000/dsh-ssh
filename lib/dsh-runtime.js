import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

/** Resolve packages shipped with the running DSH rather than the user's project. */
export function installedRequire() {
  const candidates = []
  if (process.env.DSH_INSTALL_DIR) candidates.push(join(process.env.DSH_INSTALL_DIR, 'package.json'))
  for (const resources of [process.resourcesPath, join(dirname(process.execPath), 'resources')]) {
    if (resources) candidates.push(join(resources, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'))
  }
  if (process.argv[1]) {
    let directory = dirname(resolve(process.argv[1]))
    for (let depth = 0; depth < 8; depth++) {
      candidates.push(join(directory, 'package.json'))
      const parent = dirname(directory)
      if (parent === directory) break
      directory = parent
    }
  }
  for (const candidate of new Set(candidates)) {
    try {
      if (JSON.parse(readFileSync(candidate, 'utf8')).name === '@deepseek-ai/dsh') return createRequire(candidate)
    } catch { /* Try the next bounded installation candidate. */ }
  }
  throw new Error('dsh-ssh could not locate the running DSH installation.')
}
