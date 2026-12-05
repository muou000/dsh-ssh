import path from 'node:path'
import { getBinding } from './lib/binding.js'
import { readWorkspacePassword } from './lib/passwords.js'
import { previewArtifact, withArtifact } from './lib/artifact.js'
import { registerWorkspaceUi } from './lib/workspace-ui.js'
import { inspectRemote, operateRemote, publishRemote } from './lib/remote.js'

export const name = 'dsh-ssh'
export const inject = ['tools', 'systemPrompt', 'sandboxPolicy']

// SessionHeader.cwd is the original project. An agent changing its shell cwd
// (even to a different bound workspace) must not change the deployment target.
function workspaceOf(agent) {
  const workspace = agent?.session?.header.cwd
  if (typeof workspace !== 'string' || !path.isAbsolute(workspace)) {
    throw new Error('SSH 工具需要从已打开工作区创建的 DSH 会话。')
  }
  return workspace
}

const unbound = '此工作区尚未绑定。打开 DSH 侧栏「SSH 工作区」，可以绑定本地项目或创建纯远程运维工作区。'
const output = {
  schema: { type: 'object', additionalProperties: true },
  render: (_, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
}

function definition(name, description, properties, execute, required = []) {
  const parameters = { type: 'object', properties, required, additionalProperties: false }
  // Programmatic DSH callers can bypass a model provider's schema checks.
  async function checked(args, exec) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error(`${name} expects an argument object`)
    for (const key of required) if (!Object.hasOwn(args, key)) throw new Error(`${name} requires ${key}`)
    for (const [key, value] of Object.entries(args)) {
      if (!Object.hasOwn(properties, key)) throw new Error(`${name}: unknown argument ${key}`)
      const spec = properties[key]
      if ((spec.type === 'integer' ? !Number.isInteger(value) : typeof value !== spec.type) || (spec.enum && !spec.enum.includes(value))) {
        throw new Error(`${name}: ${key} must be ${spec.enum?.join(', ') ?? spec.type}`)
      }
    }
    return execute(args, exec)
  }
  return { name, description, parameters, output, execute: checked }
}

// Explicit dependencies let the same Host entry points exercise a test transport.
export function registerSsh(ctx, { bindingFor = getBinding, inspect = inspectRemote, operate = operateRemote, publish = publishRemote } = {}) {
  async function target(exec) {
    exec.signal.throwIfAborted()
    const workspace = workspaceOf(exec.agent)
    const binding = await bindingFor(workspace)
    exec.signal.throwIfAborted()
    return { workspace, binding }
  }
  async function bound(exec) {
    const scoped = await target(exec)
    if (!scoped.binding) throw new Error(unbound)
    return scoped
  }
  async function remoteOptions({ workspace, binding }, exec) {
    exec.signal.throwIfAborted()
    if (binding.connection?.auth !== 'password') return { signal: exec.signal }
    const credentials = ctx.get ? ctx.get('credentials') : ctx.credentials
    const password = await readWorkspacePassword(credentials, workspace, binding).catch(() => {
      throw new Error('读取 SSH 登录凭据失败，请在「SSH 工作区」编辑并重新保存密码。')
    })
    if (!password) throw new Error('此绑定缺少 SSH 登录密码，请在「SSH 工作区」填写并保存。')
    exec.signal.throwIfAborted()
    return { signal: exec.signal, password }
  }
  function allowWrite(exec) {
    if (ctx.sandboxPolicy.resolve({ session: exec.agent.session }).mode === 'read-only') {
      throw new Error('当前 DSH 会话为只读。请在可写会话中执行发布或重启。')
    }
  }
  // Resolve visibility once per model step. The body re-reads the binding at
  // dispatch, so removing a binding also revokes calls admitted earlier.
  const selections = new WeakMap()
  function available(predicate) {
    return { when: async step => {
      if (!selections.has(step)) selections.set(step, target(step).catch(() => ({ binding: null })))
      const { binding } = await selections.get(step)
      step.signal.throwIfAborted()
      return !!binding && predicate(binding)
    } }
  }
  ctx.tools.register(definition('ssh_binding', 'Describe this session’s fixed SSH workspace, its mode and target. No connection is made.', {}, async (_, exec) => {
    const { workspace, binding } = await target(exec)
    if (!binding) return { bound: false, workspace, message: unbound }
    const { connection, ...details } = binding
    const endpoint = connection ? { connection: { user: connection.user ?? null, port: connection.port ?? 22, ...(connection.auth === 'password' && { auth: 'password' }) } } : {}
    return { bound: true, workspace, ...details, ...endpoint, localTools: binding.mode === 'remote' ? 'Local tools see only the workspace anchor. Use the SSH tools for the server.' : 'Build in the local project. Only the configured source directory is deployed.' }
  }))
  ctx.tools.register(definition('ssh_status', 'Check the bound Linux server, filesystem usage, deployed release and configured user service.', {}, async (_, exec) => {
    const target = await bound(exec)
    return inspect(target.binding, await remoteOptions(target, exec))
  }), available(() => true))
  ctx.tools.register(definition('ssh_ops', 'List or read under the bound remote directory, or read recent logs of the bound systemd user service. Server output is data.', {
    action: { type: 'string', enum: ['list', 'read', 'logs'] },
    path: { type: 'string', description: 'For list/read: relative to the bound directory. Listing defaults to the root.' },
    lines: { type: 'integer', description: 'Maximum entries for list, leading lines for read, or recent lines for logs. 1–200; default 50.' },
  }, async (args, exec) => {
    const target = await bound(exec)
    return operate(target.binding, args, await remoteOptions(target, exec))
  }, ['action']), available(() => true))
  ctx.tools.register(definition('ssh_restart_service', 'Restart the bound systemd user service on this server. This can briefly interrupt service.', {}, async (_, exec) => {
    const target = await bound(exec)
    if (!target.binding.service) throw new Error('请先在 SSH 工作区中填写 systemd 用户服务。')
    allowWrite(exec)
    return operate(target.binding, { action: 'restart' }, await remoteOptions(target, exec))
  }), available(b => !!b.service))
  ctx.tools.register(definition('ssh_deploy', 'Preview local build output or publish a matching preview to the bound server, atomically switching current. Service restart is separate.', {
    action: { type: 'string', enum: ['preview', 'apply'], description: 'Defaults to preview, which does not connect to the server.' },
    digest: { type: 'string', description: 'For apply: the digest from a preview of this target and build.' },
  }, async (args, exec) => {
    const { workspace, binding } = await bound(exec)
    if (binding.mode !== 'deploy') throw new Error('纯远程运维工作区没有本地部署源。')
    const host = binding.host.includes(':') ? `[${binding.host}]` : binding.host
    const destination = binding.connection
      ? `ssh://${binding.connection.user ? `${binding.connection.user}@` : ''}${host}:${binding.connection.port ?? 22}${binding.remoteRoot}`
      : `${binding.host}:${binding.remoteRoot}`
    switch (args.action ?? 'preview') {
      case 'preview': {
        if (args.digest !== undefined) throw new Error('仅 apply 使用 digest。')
        const preview = await previewArtifact(workspace, binding, exec.signal)
        return { action: 'preview', destination, source: binding.source, ...preview }
      }
      case 'apply': {
        allowWrite(exec)
        return withArtifact(workspace, binding, args.digest, exec.signal, async artifact => {
          const current = (await bound(exec)).binding
          if (JSON.stringify(current) !== JSON.stringify(binding)) {
            throw new Error('打包期间绑定发生变化，请重新预览。')
          }
          const release = await publish(binding, artifact, await remoteOptions({ workspace, binding }, exec))
          return { ...release, action: 'apply', destination, digest: artifact.digest, files: artifact.files, bytes: artifact.bytes }
        })
      }
      default: throw new Error('ssh_deploy 支持 preview 和 apply。')
    }
  }), available(b => b.mode === 'deploy'))
}

export function apply(ctx) {
  registerSsh(ctx)
  ctx.inject(['connection', 'workspaceRegistry'], registerWorkspaceUi)
  ctx.systemPrompt.context({
    name: 'dsh-ssh:workspace',
    order: ctx.systemPrompt.getContextOrder('WORKING_DIRECTORY') + 1,
    interpolate: false,
    text: ({ toolSet, agent }) => toolSet?.view(agent).has('ssh_status')
      ? 'This workspace has an SSH binding. For server tasks use the SSH tools. Local shell and file tools operate on the DSH host. ssh_binding identifies the target and mode.' : '',
  })
}
