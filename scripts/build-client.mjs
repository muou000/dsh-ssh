import { readFile, writeFile } from 'node:fs/promises'
import { createSshClient } from '../client/ssh.js'
const entry = new URL('../client.js', import.meta.url)
const source = `window.__ModuleLoader__.load({
  id: '@muou000/dsh-ssh',
  factory(require) { return (${createSshClient.toString()})(require) },
})
`.replaceAll('\r\n', '\n')
if (process.argv.includes('--check')) {
  if ((await readFile(entry, 'utf8')).replaceAll('\r\n', '\n') !== source) throw new Error('Client bundle is stale. Run npm run build:client.')
} else await writeFile(entry, source)
