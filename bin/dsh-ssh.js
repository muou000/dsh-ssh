#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { bindRemoteAnchor, bindWorkspace, getBinding, unbindWorkspace } from '../lib/binding.js'

const usage = `Usage:
  dsh-ssh bind --workspace EXISTING --mode deploy --host ALIAS --remote-root /app --source DIST [--service UNIT] [--replace]
  dsh-ssh bind --workspace EXISTING --mode remote --host ALIAS --remote-root PATH [--service UNIT] [--replace]
  dsh-ssh remote NAME --host ALIAS --remote-root PATH [--service UNIT] [--replace]
  dsh-ssh show [--workspace EXISTING]
  dsh-ssh unbind [--workspace EXISTING]

remote creates or reuses an empty local anchor and prints its absolute path. Open that path as a workspace in DSH.
Choose an OpenSSH host alias. PATH is an absolute POSIX path; / is allowed only in remote mode.
For deploy, DIST is a build directory relative to the local workspace. Use --replace to change an existing binding.
show prints the binding as JSON (null for an unbound workspace). show/unbind default to the current directory.
Bindings are stored under ~/.dsh-ssh/bindings and anchors under ~/.dsh-ssh/workspaces.
To select another data directory, set DSH_SSH_DATA_DIR to the same absolute path for the CLI and DSH.`

const text = { type: 'string' }
const workspace = { workspace: text }
const target = { host: text, 'remote-root': text, service: text, replace: { type: 'boolean' } }
const commands = {
  bind: { ...workspace, ...target, mode: text, source: text },
  remote: target,
  show: workspace,
  unbind: workspace,
}

async function main([command, ...args]) {
  if (!command || ['--help', '-h', 'help'].includes(command) || args.includes('--help')) {
    console.log(usage)
    return
  }
  if (!Object.hasOwn(commands, command)) throw new Error(`Unknown command: ${command}`)
  const { values, positionals } = parseArgs({ args, options: commands[command], allowPositionals: command === 'remote' })
  if (command === 'show') {
    console.log(JSON.stringify(await getBinding(values.workspace ?? process.cwd()), null, 2))
    return
  }
  if (command === 'unbind') {
    await unbindWorkspace(values.workspace ?? process.cwd(), { fromCli: true })
    return
  }
  const value = { host: values.host, remoteRoot: values['remote-root'], service: values.service }
  if (command === 'remote') {
    if (positionals.length !== 1) throw new Error('remote requires exactly one workspace name')
    console.log(await bindRemoteAnchor(positionals[0], value, { replace: values.replace, fromCli: true }))
    return
  }
  if (!values.workspace) throw new Error('bind requires --workspace EXISTING')
  if (values.source !== undefined) value.source = values.source
  console.log(JSON.stringify(await bindWorkspace(values.workspace, { ...value, mode: values.mode }, { replace: values.replace, fromCli: true }), null, 2))
}

main(process.argv.slice(2)).catch(err => {
  console.error(`dsh-ssh: ${err.message}\nSee dsh-ssh --help for usage.`)
  process.exitCode = 1
})
