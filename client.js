window.__ModuleLoader__.load({
  id: '@muou000/dsh-ssh',
  factory(require) { return (function createSshClient(require) {
  const React = require('react')
  const h = React.createElement
  const namespace = 'dshSshManager'
  const bindingListeners = new Set()
  const terminalPanel = '@muou000/dsh-ssh/terminal'
  const base = 'api/dsh-ssh/manage/'
  const terminalBase = 'api/dsh-ssh/terminal/'

  const zh = {
    bindingChanged: '工作区绑定已更改，当前终端仍连接原服务器。断开并重新连接后生效。', outputTruncated: '已省略较早的输出',
    title: 'SSH 工作区', intro: '管理本地项目的部署目标，或为服务器创建独立的运维会话。', chooserTitle: 'SSH 工作区', chooserDescription: '将本地工作区绑定到 SSH 服务器，或创建远程工作区。', backToCreate: '返回新建',
    backToActions: '返回 SSH 操作', bindLocal: '绑定本地工作区', createRemote: '新建远程工作区', bindLocalIntro: '关联已有的本地工作区和 SSH 服务器，用于部署或运维。',
    remoteChoiceIntro: '为服务器上的目录创建独立的运维工作区。', workspaceSetup: '工作区设置', directorySetup: '目录与服务', manageEmpty: '还没有已绑定的 SSH 工作区。',
    terminalTitle: 'SSH 终端', terminalIntro: '直接连接已保存的服务器绑定，在 DSH 侧栏输入并执行命令。', terminalRefresh: '刷新工作区', terminalConnect: '连接', terminalConnecting: '正在连接…', terminalDisconnect: '断开', terminalClear: '清屏', terminalInterrupt: '中断', terminalSend: '执行', terminalChoose: '请选择 SSH 工作区', terminalEmpty: '还没有可用的 SSH 绑定，请先在「SSH 工作区」中配置服务器。', terminalOffline: '工作区列表加载失败，请刷新后重试。', terminalExited: 'SSH 会话已退出。', terminalFailed: 'SSH 会话连接失败。', terminalError: '终端操作失败', terminalHint: '命令会在所选服务器上运行。密码输入请使用 SSH 工作区的凭据设置。', terminalReady: 'SSH 终端进程已启动', terminalPlaceholder: '输入命令，例如 uname -a',
    refresh: '刷新', refreshing: '正在刷新…', retry: '重试', back: '返回工作区列表', cancel: '取消',
    local: '绑定本地项目', remote: '新建远程工作区', edit: '编辑绑定', unbind: '解除绑定',
    list: '已绑定工作区', empty: '还没有 SSH 工作区。选择上方的绑定或新建操作开始。',
    deployType: '本地部署', remoteType: '远程运维', open: '打开会话', opening: '正在打开…',
    localIntro: '选择 DSH 项目和构建产物目录，Agent 即可预览并发布到绑定的服务器。',
    remoteIntro: 'DSH 会为服务器创建本地会话入口，远程文件通过 SSH 按需读取。',
    editIntro: '保存后，此工作区内的 SSH 工具将使用新的连接设置。',
    workspace: '本地工作区', pick: '选择或添加工作区', choose: '请选择工作区', noLocal: '没有可绑定的本地工作区。请先添加本地工作区，或在管理页面编辑已有绑定。',
    mode: '用途', deployMode: '本地部署', remoteMode: '远程运维',
    reuse: '复用已有工作区', reuseNone: '手动填写连接', reuseHint: '选择已有 SSH 工作区，自动带入主机、认证、远程目录和服务设置。',
    name: '工作区名称', nameHint: '用于命名本地会话入口；支持字母、数字、点、下划线和短横线。',
    connection: '连接方式', direct: '主机地址', alias: 'OpenSSH 配置别名',
    host: '主机地址', aliasField: '主机别名', aliasHint: '使用 DSH 主机账户的 OpenSSH 配置、密钥和已信任主机记录。',
    auth: '认证方式', keyAuth: '密钥 / SSH agent', passwordAuth: '密码', password: 'SSH 登录密码', passwordUser: 'SSH 用户名',
    user: 'SSH 用户名（可选）', userHint: '默认 SSH 用户', port: 'SSH 端口', key: '私钥文件路径（可选）',
    keyHint: '使用与服务器公钥配对的本机私钥；留空使用 SSH agent 或默认密钥。加密私钥请先在 SSH agent 中解锁。',
    passwordHint: '测试时仅用于本次连接。保存绑定后，密码由本机 DSH 凭据服务管理。', passwordTrust: '核实并信任此主机后，再继续密码登录或保存。',
    keepPassword: '留空继续使用此工作区已保存的密码，输入新密码可更换。',
    passwordRequired: '请输入 SSH 登录密码。', passwordUserRequired: '密码登录需要 SSH 用户名。',
    securePassword: '请通过 HTTPS 或在 DSH 主机使用 localhost 打开页面，再提交 SSH 密码。',
    root: '远程目录', deployRootHint: '首次发布需要一个专用空目录，或可由 SSH 用户创建的路径。',
    execLabel: '允许 AI 执行远程命令（完全访问模式）', execHint: '以 SSH 账户权限运行，可修改文件，访问范围不限于下方目录。此绑定的所有会话共享授权。',
    remoteRootHint: '用绝对路径限定 Agent 可以浏览的范围。', rootAll: '选择 / 将允许 Agent 浏览该账户可读取的整个服务器文件系统。', source: '本地产物目录',
    sourceHint: '相对于本地工作区的构建目录，例如 dist。', service: 'systemd 用户服务（可选）',
    serviceHint: '指定后可读取该服务的日志和重启服务。', save: '保存绑定', create: '创建工作区', saving: '正在保存…',
    test: '测试连接', testing: '正在连接…', reachable: 'SSH 连接成功', absent: '远程目录尚不存在。',
    hostKey: '首次连接：核对服务器指纹', verify: '请通过独立渠道向服务器管理员核对下列完整指纹。相符后再信任并继续。',
    fingerprint: 'SHA-256 指纹', algorithm: '密钥算法', destination: '服务器', trust: '信任并继续', reject: '取消本次连接',
    busyTrust: '正在确认…', trustedCancel: '已取消本次连接。',
    saved: '绑定已保存', created: '已创建远程工作区', untested: '此配置尚未测试 SSH 连接，可在编辑绑定时测试。', removing: '正在移除…', removed: '绑定已解除',
    unbindTitle: '解除这个工作区的 SSH 绑定？', unbindHint: '本地目录、远端文件和已有会话将保留。', forget: '删除记录', forgetTitle: '删除这条失效的 SSH 记录？', forgetHint: '这只会移除 DSH 中无法读取的绑定记录。', manage: '管理 SSH 工作区',
    failed: '操作失败', forbidden: '此操作需要在 DSH Host 的本机所有者会话中执行。',
    invalidResponse: 'Host 返回了无法识别的结果，请刷新后重试。',
    loadError: '工作区列表加载失败', conflict: '绑定或名称发生冲突。请返回列表刷新后重试。',
    selectWorkspace: '请选择要绑定的本地项目。', alreadyBound: '此项目已有 SSH 绑定，请在列表中选择「编辑绑定」。',
    invalidName: '请输入有效的工作区名称，例如 site-ops。', invalidHost: '请填写 SSH 主机地址或配置别名。',
    invalidPort: 'SSH 端口必须是 1 到 65535 之间的整数。', invalidRoot: '请填写远程 Linux 绝对路径；发布目录必须在 / 下。',
    invalidSource: '请填写工作区内的相对构建目录，例如 dist。', invalidKey: '请填写 Host 上的绝对密钥路径或 ~/.ssh/...。',
    sync: 'DSH 工作区列表尚未同步。请刷新后重新打开。', recordError: '绑定记录无法读取',
  }
  const en = {
    bindingChanged: 'The binding changed. This terminal is still connected to the original server. Disconnect and reconnect to use the new binding.', outputTruncated: 'Earlier output omitted',
    title: 'SSH workspaces', intro: 'Manage deployment targets for local projects and open dedicated server operations sessions.', chooserTitle: 'SSH workspace', chooserDescription: 'Bind a local workspace to an SSH server or create a remote workspace.', backToCreate: 'Back to workspace creation',
    backToActions: 'Back to SSH actions', bindLocal: 'Bind local workspace', createRemote: 'Create remote workspace', bindLocalIntro: 'Connect an existing local workspace to a server for deployment or remote operations.',
    remoteChoiceIntro: 'Create a dedicated workspace for a directory on the server.', workspaceSetup: 'Workspace settings', directorySetup: 'Directories and service', manageEmpty: 'No SSH workspaces are bound yet.',
    terminalTitle: 'SSH terminal', terminalIntro: 'Connect to a saved server binding and run commands directly in the DSH sidebar.', terminalRefresh: 'Refresh workspaces', terminalConnect: 'Connect', terminalConnecting: 'Connecting…', terminalDisconnect: 'Disconnect', terminalClear: 'Clear', terminalInterrupt: 'Interrupt', terminalSend: 'Run', terminalChoose: 'Choose an SSH workspace', terminalEmpty: 'No SSH bindings are available. Configure a server in SSH workspaces first.', terminalOffline: 'Could not load workspaces. Refresh and try again.', terminalExited: 'The SSH session has exited.', terminalFailed: 'The SSH session failed.', terminalError: 'Terminal operation failed', terminalHint: 'Commands run on the selected server. Configure password authentication in SSH workspaces.', terminalReady: 'SSH terminal process started', terminalPlaceholder: 'Enter a command, such as uname -a',
    refresh: 'Refresh', refreshing: 'Refreshing…', retry: 'Retry', back: 'Back to workspaces', cancel: 'Cancel',
    local: 'Bind a local project', remote: 'New remote workspace', edit: 'Edit binding', unbind: 'Unbind',
    list: 'Bound workspaces', empty: 'No SSH workspaces yet. Bind a project or create a remote workspace to start.',
    deployType: 'Local deployment', remoteType: 'Remote operations', open: 'Open session', opening: 'Opening…',
    localIntro: 'Choose a DSH project and its build directory to preview and publish releases to the bound server.',
    remoteIntro: 'DSH creates a local entry for server sessions. Remote files are read over SSH on demand.',
    editIntro: 'After saving, SSH tools in this workspace will use the updated connection settings.',
    workspace: 'Local workspace', pick: 'Choose or add a workspace', choose: 'Choose a workspace', noLocal: 'No local workspaces are available to bind. Add a local workspace first, or edit an existing SSH binding from Manage SSH workspaces.',
    mode: 'Purpose', deployMode: 'Local deployment', remoteMode: 'Remote operations',
    reuse: 'Reuse existing workspace', reuseNone: 'Enter connection manually', reuseHint: 'Choose an existing SSH workspace to fill its host, authentication, remote directory and service settings.',
    name: 'Workspace name', nameHint: 'Names the local session directory. Use letters, numbers, dots, underscores or hyphens.',
    connection: 'Connection method', direct: 'Host address', alias: 'OpenSSH config alias',
    host: 'Host address', aliasField: 'Host alias', aliasHint: 'Use the DSH host account’s OpenSSH configuration, keys and trusted host records.',
    auth: 'Authentication', keyAuth: 'Key / SSH agent', passwordAuth: 'Password', password: 'SSH login password', passwordUser: 'SSH username',
    user: 'SSH user (optional)', userHint: 'Default SSH user', port: 'SSH port', key: 'Private key file path (optional)',
    keyHint: 'Use the local private key paired with the server’s authorized public key. Leave blank for the SSH agent or default keys. Unlock encrypted keys in the SSH agent first.',
    passwordHint: 'Testing uses this password for one connection. Saving stores it in the DSH Host credential service.', passwordTrust: 'Verify and trust this host before continuing with password login or saving the binding.',
    keepPassword: 'Leave blank to keep this workspace’s saved password, or enter a replacement.',
    passwordRequired: 'Enter the SSH login password.', passwordUserRequired: 'Enter the SSH username for password authentication.',
    securePassword: 'Open DSH over HTTPS or on localhost on the DSH host to submit an SSH password.',
    root: 'Remote directory', deployRootHint: 'First deployment needs a dedicated empty directory or a path the SSH user can create.',
    execLabel: 'Allow AI commands in full-access sessions', execHint: 'Runs as the SSH user. Commands can change files outside this directory. All sessions sharing the binding inherit this permission.',
    remoteRootHint: 'An absolute path defining where the agent can browse.', rootAll: 'Choosing / lets the agent browse the entire server filesystem readable by this SSH account.', source: 'Build directory',
    sourceHint: 'A build directory relative to the local workspace, such as dist.', service: 'systemd user service (optional)',
    serviceHint: 'Specify a user service to enable logs and restart.', save: 'Save binding', create: 'Create workspace', saving: 'Saving…',
    test: 'Test connection', testing: 'Connecting…', reachable: 'SSH connection succeeded', absent: 'The remote directory does not exist yet.',
    hostKey: 'First connection: verify host key', verify: 'Verify the complete fingerprint below with the server administrator through an independent channel before trusting this key.',
    fingerprint: 'SHA-256 fingerprint', algorithm: 'Key algorithm', destination: 'Server', trust: 'Trust and continue', reject: 'Cancel connection',
    busyTrust: 'Confirming…', trustedCancel: 'Connection cancelled.',
    saved: 'Binding saved', created: 'Remote workspace created', untested: 'This configuration has not been tested. Open Edit binding to test SSH.', removing: 'Removing…', removed: 'Binding removed',
    unbindTitle: 'Remove this workspace’s SSH binding?', unbindHint: 'Local folders, remote files and existing sessions are retained.', forget: 'Delete record', forgetTitle: 'Delete this stale SSH record?', forgetHint: 'This removes the unreadable binding record from DSH.', manage: 'Manage SSH workspaces',
    failed: 'Operation failed', forbidden: 'This action requires a local owner session on the DSH host.',
    invalidResponse: 'Unexpected Host response. Refresh and try again.',
    loadError: 'Could not load workspaces', conflict: 'The binding or name conflicts with a change. Go back, refresh and try again.',
    selectWorkspace: 'Choose the local project to bind.', alreadyBound: 'This project is already bound. Use Edit binding in the list.',
    invalidName: 'Enter a valid workspace name, such as site-ops.', invalidHost: 'Enter an SSH host address or config alias.',
    invalidPort: 'The SSH port must be an integer between 1 and 65535.', invalidRoot: 'Enter an absolute Linux path. A deployment directory must be below /.',
    invalidSource: 'Enter a relative build directory within the workspace, such as dist.', invalidKey: 'Enter an absolute path on the Host or ~/.ssh/....',
    sync: 'The DSH workspace list is still syncing. Refresh and try opening again.', recordError: 'Could not read the binding',
  }

  function problem(key, detail = '') { return Object.assign(new Error(detail), { uiKey: key }) }
  function feedback(key, detail = '', kind = 'info') { return { key, detail, kind } }
  function errorMessage(error) {
    if (error && typeof error.message === 'string') return error.message
    return error === undefined || error === null ? '' : String(error)
  }
  async function request(action, body, signal) {
    if (body?.password !== undefined && globalThis.isSecureContext === false) throw problem('securePassword')
    const timeout = AbortSignal.timeout(65000)
    const options = { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout }
    if (body?.password !== undefined) options.redirect = 'error'
    if (body !== undefined) {
      options.headers = { 'content-type': 'application/json' }
      options.body = JSON.stringify(body)
    }
    const response = await fetch(base + action, options)
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      if ([401, 403].includes(response.status)) throw problem('forbidden', data?.message)
      if (response.status === 409 && data?.error === 'conflict') throw problem('conflict', data.message)
      throw problem('failed', data?.message || `HTTP ${response.status}`)
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw problem('invalidResponse')
    if (['bind', 'unbind', 'remote', 'forget'].includes(action)) {
      for (const notify of bindingListeners) notify(data.workspace?.id ?? data.removed)
    }
    return data
  }
  async function terminalRequest(action, body, signal) {
    const response = await fetch(terminalBase + action, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(65000)]),
      headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      const error = problem('terminalError', data?.message || `HTTP ${response.status}`)
      error.remoteCode = data?.error
      throw error
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw problem('terminalError')
    return data
  }

  function draftFor(kind, row) {
    const b = row?.binding
    return {
      allowExec: kind === 'edit' && b?.allowExec === true,
      kind, id: row?.id ?? '', original: b ?? null, mode: b?.mode ?? (kind === 'remote' ? 'remote' : 'deploy'),
      method: b && !b.connection ? 'alias' : 'direct', host: b?.host ?? '', root: b?.remoteRoot ?? '',
      user: b?.connection?.user ?? '', port: String(b?.connection?.port ?? ''), key: b?.connection?.identityFile ?? '',
      auth: b?.connection?.auth === 'password' ? 'password' : 'key',
      name: '', source: b?.source ?? 'dist', service: b?.service ?? '', reuseFrom: '',
    }
  }

  function canKeepPassword(d) {
    const b = d.original
    return d.kind === 'edit' && d.method === 'direct' && d.auth === 'password' && b?.connection?.auth === 'password'
      && b.host.toLowerCase() === d.host.trim().toLowerCase() && (b.connection.port ?? 22) === Number(d.port.trim() || 22)
      && b.connection.user === d.user.trim()
  }

  function bindingOf(d) {
    const host = d.host.trim(), remoteRoot = d.root.trim(), service = d.service.trim()
    if (!host || /\s/.test(host)) throw problem('invalidHost')
    if (!remoteRoot.startsWith('/') || remoteRoot.includes('\\') || remoteRoot.split('/').includes('..') ||
      (d.mode === 'deploy' && !remoteRoot.split('/').some(p => p && p !== '.'))) throw problem('invalidRoot')
    const binding = { mode: d.mode, host, remoteRoot }
    if (d.allowExec === true) binding.allowExec = true
    if (d.mode === 'deploy') {
      const source = d.source.trim()
      if (!source || /^[a-z]:|^[\\/]/i.test(source) || source.split(/[\\/]/).includes('..') || !source.split(/[\\/]/).some(p => p && p !== '.')) throw problem('invalidSource')
      binding.source = source
    }
    if (service) binding.service = service
    if (d.method === 'direct') {
      const connection = {}, port = d.port.trim(), key = d.key.trim()
      if (port && (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)) throw problem('invalidPort')
      if (port) connection.port = Number(port)
      if (d.user.trim()) connection.user = d.user.trim()
      if (d.auth === 'password') {
        if (!connection.user) throw problem('passwordUserRequired')
        connection.auth = 'password'
      } else if (key) {
        if (!/^(?:~\/|\/|[a-z]:[\\/]|\\\\)/i.test(key)) throw problem('invalidKey')
        connection.identityFile = key
      }
      binding.connection = connection
    }
    return binding
  }

  function saveArgs(d, binding) {
    if (d.kind === 'remote') {
      const name = d.name.trim()
      if (!/^[a-z0-9][a-z0-9_.-]{0,79}$/i.test(name)) throw problem('invalidName')
      return ['remote', { name, binding }]
    }
    if (!d.id) throw problem('selectWorkspace')
    return ['bind', { id: d.id, binding, expected: d.original }]
  }

  function workspace(value) {
    if (!value || typeof value.id !== 'string' || !value.id || typeof value.directory !== 'string') throw problem('invalidResponse')
    return value
  }
  function needsTrust(reply) {
    if (reply.status === 'trusted') return false
    if (reply.status !== 'needs-trust' || !reply.host || !Number.isInteger(reply.port) || !reply.algorithm ||
      !/^SHA256:[\w+/=-]+$/.test(reply.fingerprint) || typeof reply.challenge !== 'string' || !reply.challenge) throw problem('invalidResponse')
    return true
  }

  // Own pending requests in the mounted panel. An edited draft can never reuse an
  // earlier fingerprint challenge. The Host independently verifies the token and fingerprint.
  function createModel(call = request, openWorkspace, onPicked) {
    let state = { rows: [], loaded: false, busy: '', form: null, pending: null, remove: null, notice: null, result: null, tested: null }
    let active
    let enteredPassword = ''
    let passwordInputKey = 0
    function clearPassword() {
      enteredPassword = ''
      passwordInputKey++ // remount the uncontrolled input to clear the DOM as well
    }
    function password(value) {
      if (active || state.form?.method !== 'direct' || state.form.auth !== 'password' || typeof value !== 'string') return
      enteredPassword = value
      set({ pending: null, tested: null, result: null, notice: null })
    }
    function passwordArgs(form, binding, action) {
      if (binding.connection?.auth !== 'password') return {}
      if (enteredPassword !== '') return { password: enteredPassword }
      if (form.reuseFrom) return { reuseFrom: form.reuseFrom }
      if (!canKeepPassword(form)) throw problem('passwordRequired')
      return action === 'test' ? { id: form.id, expected: form.original } : {}
    }
    const listeners = new Set()
    function set(patch) {
      state = { ...state, ...patch }
      for (const notify of listeners) notify()
    }
    async function run(busy, fn) {
      if (active) return
      const life = new AbortController()
      active = life
      set({ busy, notice: null })
      try {
        const update = patch => { life.signal.throwIfAborted(); set(patch) }
        const send = async (key, data) => {
          life.signal.throwIfAborted()
          const value = await call(key, data, life.signal)
          life.signal.throwIfAborted()
          return value
        }
        await fn(send, update, life.signal)
      } catch (err) {
        if (!life.signal.aborted) {
          const key = err.uiKey || (busy === 'refresh' ? 'loadError' : 'failed')
          const invalidated = key === 'forbidden' || err.catalogUnavailable
            ? { rows: [], loaded: false, form: null, remove: null, pending: null, result: null, tested: null } : {}
          const detail = enteredPassword && String(err.message).includes(enteredPassword) ? '' : err.message
          if (invalidated.form === null) clearPassword()
          set({ ...invalidated, notice: feedback(key, detail, 'error') })
        }
      } finally {
        if (active === life) { active = undefined; set({ busy: '' }) }
      }
    }
    function retain(row) {
      const rows = state.rows.filter(r => r.id !== row.id)
      rows.unshift(row)
      return rows
    }
    async function rowsFrom(send) {
      try {
        const { workspaces } = await send('workspaces')
        if (!Array.isArray(workspaces)) throw problem('invalidResponse')
        return workspaces.map(workspace)
      } catch (err) {
        throw Object.assign(problem(err.uiKey || 'loadError', err.message), { catalogUnavailable: true })
      }
    }
    async function complete(intent, form, binding, send, update) {
      if (intent === 'test') {
        const { status } = await send('test', { binding, ...passwordArgs(form, binding, 'test') })
        if (!status || typeof status !== 'object') throw problem('invalidResponse')
        const summary = { hostname: status.hostname, exists: status.exists, current: status.current }
        update({ tested: { form, name: status.hostname || binding.host }, result: { kind: 'test', status: summary }, notice: feedback('reachable', status.hostname || binding.host, 'success') })
        return
      }
      const [action, args] = saveArgs(form, binding)
      const row = workspace((await send(action, { ...args, ...passwordArgs(form, binding, action) })).workspace)
      clearPassword()
      update({ rows: retain(row), form: null, pending: null, result: { kind: 'save', row, tested: state.tested?.form === form ? state.tested.name : null }, tested: null, notice: feedback(action === 'remote' ? 'created' : 'saved', row.directory, 'success') })
      if (action === 'remote' && typeof onPicked === 'function') {
         try { onPicked(row.directory) } catch {}
       }
    }
    return {
      snapshot: () => state,
      subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
      password, passwordInputKey: () => passwordInputKey,
      stop() { active?.abort(); active = undefined; clearPassword(); set({ busy: '', pending: null, tested: null }) },
      load: () => run('refresh', async (send, update) => update({ rows: await rowsFrom(send), loaded: true })),
      begin(kind, row) {
        if (active || !state.loaded || (kind === 'edit' && !row?.binding)) return
        clearPassword()
        set({ form: draftFor(kind, row), tested: null, result: null, pending: null, remove: null, notice: null })
      },
      back() {
        if (active) return
        clearPassword()
        set({ form: null, tested: null, result: null, pending: null, remove: null, notice: null })
      },
      field(key, value) {
        if (key === 'password') return password(value)
        const draft = state.form
        if (active || !draft || !['id', 'mode', 'method', 'auth', 'host', 'user', 'port', 'key', 'name', 'root', 'source', 'service', 'allowExec'].includes(key)) return
        if (key === 'id' && draft.kind !== 'local') return
        if (value !== draft[key] && ['id', 'method', 'auth', 'host', 'user', 'port', 'key', 'name', 'root', 'mode'].includes(key)) {
          if (key !== 'root' && key !== 'mode') clearPassword()
          const next = { ...draft, allowExec: false, [key]: value }
          if (['method', 'auth', 'host', 'user', 'port', 'key'].includes(key)) next.reuseFrom = ''
          set({ form: next, pending: null, tested: null, notice: null, result: null })
          return
        }
        set({ form: { ...draft, [key]: value }, pending: null, tested: null, notice: null, result: null })
      },
      reuse(id) {
        const draft = state.form
        if (active || !draft || draft.kind !== 'local') return
        const source = state.rows.find(row => row.id === id)
        if (!id) {
          clearPassword()
          set({ form: { ...draft, reuseFrom: '' }, pending: null, tested: null, notice: null, result: null })
          return
        }
        if (!source?.binding || source.error) return
        const { method, host, root, user, port, key, auth, service } = draftFor('local', source)
        clearPassword()
        set({ form: { ...draft, allowExec: false, method, host, root, user, port, key, auth, service, reuseFrom: id }, pending: null, tested: null, notice: null, result: null })
      },
      choose(id) {
        if (active || state.form?.kind !== 'local') return
        clearPassword()
        set({ form: { ...state.form, allowExec: false, id: '' }, pending: null, result: null, tested: null })
        return run('refresh', async (send, update) => {
          const rows = await rowsFrom(send)
          update({ rows, loaded: true })
          const row = rows.find(r => r.id === id)
          if (!row) throw problem('selectWorkspace')
          if (row.binding || row.error) throw problem(row.error ? 'recordError' : 'alreadyBound', row.error || '')
          update({ form: { ...state.form, id: row.id } })
        })
      },
      submit(intent) {
        const form = state.form
        if (!state.loaded || !form || state.pending || !['test', 'save'].includes(intent)) return
        return run(intent, async (send, update) => {
          const binding = bindingOf(form)
          const canReusePassword = !!form.reuseFrom
          if (binding.connection?.auth === 'password' && (enteredPassword || (!canKeepPassword(form) && !canReusePassword)) && globalThis.isSecureContext === false) throw problem('securePassword')
          if (binding.connection?.auth === 'password' && !enteredPassword && !canKeepPassword(form) && !canReusePassword) throw problem('passwordRequired')
          if (intent === 'save') saveArgs(form, binding)
          update(intent === 'test' ? { result: null, tested: null } : { result: null })
          if (binding.connection) {
            const probe = await send('probe', { binding })
            if (needsTrust(probe)) { update({ pending: { probe, binding, intent, form } }); return }
          }
          await complete(intent, form, binding, send, update)
        })
      },
      confirm() {
        const pending = state.pending
        if (!pending || pending.form !== state.form) return
        return run('trust', async (send, update) => {
          update({ pending: null })
          const { intent, form, binding, probe } = pending
          const answer = await send('trust', { binding, challenge: probe.challenge, fingerprint: probe.fingerprint })
          if (answer.status !== 'trusted' || answer.fingerprint !== probe.fingerprint) throw problem('invalidResponse')
          await complete(intent, form, binding, send, update)
        })
      },
      reject() {
        if (active) return
        clearPassword()
        set({ pending: null, tested: null, result: null, notice: feedback('trustedCancel') })
      },
      askRemove(row) { if (!active && state.loaded) set({ remove: row, result: null, notice: null }) },
      unbind() {
        const row = state.remove
        if (!state.loaded || !row?.binding) return
        return run('unbind', async (send, update) => {
          const unbound = workspace((await send('unbind', { id: row.id, expected: row.binding })).workspace)
          update({ rows: retain(unbound), remove: null, result: null, notice: feedback('removed', unbound.directory, 'success') })
        })
      },
      forget() {
        const row = state.remove
        if (!state.loaded || !row?.stale || typeof row.expected !== 'string') return
        return run('forget', async (send, update) => {
          const answer = await send('forget', { id: row.id, expected: row.expected })
          if (!answer || answer.removed !== row.id) throw problem('invalidResponse')
          update({ rows: state.rows.filter(current => current.id !== row.id), remove: null, result: null, notice: feedback('removed', row.directory, 'success') })
        })
      },
      open: row => state.loaded && run('open', (_send, _update, signal) => openWorkspace(row.id, signal)),
    }
  }

  // A newly registered anchor also arrives through DSH's Workspace follow stream.
  // Wait for its id before openWorkspace reads the Client catalog.
  async function enter(ctx, id, signal) {
    const source = ctx.workspaces.list
    const present = () => source.getSnapshot().items.some(item => item.workspaceId === id)
    if (!present()) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(problem('sync')), 5000)
        let stop = () => {}
        function finish(error) { clearTimeout(timer); stop(); signal.removeEventListener('abort', abort); error ? reject(error) : resolve() }
        function abort() { finish(signal.reason) }
        function check() { if (present()) finish() }
        stop = source.subscribe(check)
        signal.addEventListener('abort', abort, { once: true })
        if (signal.aborted) abort(); else check()
      })
    }
    signal.throwIfAborted()
    return ctx.uiWorkspace.openWorkspace(id)
  }

  const css = `
.dsr-inline{min-width:0;container-type:inline-size}.dsr-inline-actions{margin-bottom:12px}
.dsr-dedicated{min-width:0;container-type:inline-size;color:var(--dsw-alias-label-primary)}
.dsr-card-list{display:grid;gap:10px;margin:0 0 14px;padding:0;list-style:none}
.dsr-btn.dsr-card{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;padding:14px 16px;text-align:start;border-radius:10px}
.dsr-card-copy{display:grid;gap:3px;min-width:0;overflow-wrap:anywhere}
.dsr-card-title{font-size:14px;font-weight:600;line-height:1.5}
.dsr-card-description{color:var(--dsw-alias-label-secondary);line-height:1.5}
.dsr-chevron{flex:none;width:7px;height:7px;margin-inline-end:3px;border-block-start:1.5px solid currentColor;border-inline-end:1.5px solid currentColor;transform:rotate(45deg);color:var(--dsw-alias-label-secondary)}
.dsr-chevron:dir(rtl){transform:rotate(-45deg)}
.dsr-subhead{margin:0;font-size:18px;font-weight:600;line-height:1.4}
.dsr-subhead:focus,.dsr-callout[tabindex]:focus{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.dsr-subheader{display:grid;gap:6px;margin-bottom:18px}.dsr-subheader .dsr-sub{margin:0}
.dsr-btn.dsr-text-btn{border-color:transparent;background:transparent;color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:.18em}
.dsr-dedicated .dsr-btn.dsr-primary{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-2)}
@media(hover:hover){.dsr-dedicated .dsr-btn.dsr-primary:not(:disabled):hover{opacity:.85}}
.dsr-form-group{min-inline-size:0;border:0;margin:0;padding:0}.dsr-form-group+.dsr-form-group{margin-top:20px;padding-top:12px;border-block-start:1px solid var(--dsw-alias-border-l3)}
.dsr-form-group legend{font-size:13px;font-weight:600;padding:0 8px 0 0;margin-bottom:8px}
.dsr-workspace-field{display:grid;gap:8px;justify-items:start}.dsr-workspace-field .dsr-field{width:100%}
.dsr-form .dsr-buttons{padding-top:14px;border-block-start:1px solid var(--dsw-alias-border-l3)}
.dsr-page{height:100%;min-height:0;box-sizing:border-box;padding:28px clamp(24px,4vw,48px) 48px;overflow:auto;color:var(--dsw-alias-label-primary);font:inherit;container-type:inline-size}
html[data-platform=darwin] .dsr-page{padding-top:calc(28px + var(--dsh-frame-top-clearance,0px))}
.dsr-content{max-width:880px;margin:0 auto}.dsr-top,.dsr-actions,.dsr-row,.dsr-choices,.dsr-buttons{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.dsr-top,.dsr-row{justify-content:space-between;gap:14px}.dsr-top{margin:0 0 24px}.dsr-heading{margin:0;font:inherit;font-size:24px;font-weight:600;line-height:1.35;letter-spacing:-.02em}.dsr-sub,.dsr-hint,.dsr-empty,.dsr-path{color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}.dsr-sub,.dsr-empty{font-size:14px;line-height:1.65;margin:5px 0 0}.dsr-hint,.dsr-path{font-size:12px;line-height:1.6}.dsr-path{display:block}.dsr-choices{gap:10px;margin:12px 0 30px}.dsr-section{font-size:15px;font-weight:600;margin:20px 0 12px}.dsr-row{border-top:1px solid var(--dsw-alias-border-l3);padding:14px 0}.dsr-id{min-width:0;flex:1 1 240px}.dsr-name{overflow-wrap:anywhere;font-size:14px;font-weight:550}.dsr-actions{gap:6px}.dsr-identity{font-family:ui-monospace,monospace;overflow-wrap:anywhere}.dsr-type{font-size:12px;font-weight:400;color:var(--dsw-alias-label-tertiary);margin-left:8px}
.dsr-btn,.dsr-field input,.dsr-field select{font:inherit;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}.dsr-btn{min-height:32px;padding:5px 12px;font-size:13px;cursor:pointer}.dsr-btn:disabled{opacity:.5;cursor:default}.dsr-primary{background:var(--dsw-alias-state-business-primary);border-color:transparent;color:var(--dsw-alias-label-on-color,var(--dsw-alias-bg-layer-2))}.dsr-danger,.dsr-error{color:var(--dsw-alias-state-error-primary)}.dsr-btn:focus-visible,.dsr-field :is(input,select):focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}@media(hover:hover){.dsr-btn:not(:disabled):not(.dsr-primary):hover{background:var(--dsw-alias-interactive-bg-hover)}}
.dsr-form{max-width:720px}.dsr-field{display:flex;flex-direction:column;gap:5px;margin:0;min-width:0;font-size:13px}.dsr-field input,.dsr-field select{width:100%;min-width:0;height:36px;padding:5px 9px}.dsr-field input::placeholder{color:var(--dsw-alias-label-tertiary)}.dsr-rows{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}.dsr-wide{grid-column:1/-1}.dsr-buttons{margin-top:20px;gap:8px}.dsr-callout{padding:12px 16px;margin:16px 0;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);font-size:13px;line-height:1.55;overflow-wrap:anywhere}.dsr-callout dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 12px;margin:10px 0}.dsr-callout dd{margin:0;overflow-wrap:anywhere}.dsr-callout dt{color:var(--dsw-alias-label-secondary)}.dsr-callout p{margin:5px 0}.dsr-list{list-style:none;padding:0;margin:0}.dsr-btn svg{vertical-align:-2px;margin-right:6px}.dsr-back{margin-bottom:14px}
@container(max-width:540px){.dsr-rows{grid-template-columns:minmax(0,1fr)}.dsr-top{align-items:flex-start}.dsr-heading{font-size:21px}}@media(max-width:767px){.dsr-page{padding-left:20px;padding-right:20px}}@media(pointer:coarse){.dsr-field input,.dsr-field select{font-size:16px}}`

  function Icon({ size = 18 }) {
    return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('rect', { x: 2.5, y: 4, width: 19, height: 15, rx: 3 }), h('path', { d: 'm6.5 8 3.5 3-3.5 3m6 0h4.5' }))
  }
  function button(text, click, opts = {}) {
    return h('button', { type: 'button', onClick: click, ...opts, className: `dsr-btn ${opts.className || ''}` }, text)
  }
  function Feedback({ state, t, model, externalBusy = false }) {
    const n = state.notice
    if (!n) return null
    const saved = state.result?.kind === 'save'
    return h('div', { className: `dsr-callout${n.kind === 'error' ? ' dsr-error' : ''}`, role: n.kind === 'error' ? 'alert' : 'status' },
      h('strong', null, t(n.key)), n.detail && h('div', { className: 'dsr-identity' }, n.detail),
      state.result?.kind === 'test' && state.result.status.exists === false && h('p', null, t('absent')),
      saved && n.kind === 'success' && h('p', null, state.result.tested ? `${t('reachable')} · ${state.result.tested}` : t('untested')),
      saved && button(t('open'), () => model.open(state.result.row), { disabled: !!state.busy || externalBusy }))
  }
  function Trust({ pending, busy, model, t }) {
    const summary = React.useRef(null)
    const hintId = React.useId()
    React.useEffect(() => { if (pending) summary.current?.focus() }, [pending])
    if (!pending) return null
    const p = pending.probe
    return h('section', { className: 'dsr-callout', role: 'group', ref: summary, tabIndex: -1, 'aria-label': t('hostKey'), 'aria-describedby': hintId }, h('strong', null, t('hostKey')), h('p', { id: hintId }, t('verify')),
      h('dl', null, h('dt', null, t('destination')), h('dd', null, `${p.host}:${p.port}`), h('dt', null, t('algorithm')), h('dd', null, p.algorithm),
        h('dt', null, t('fingerprint')), h('dd', { className: 'dsr-identity' }, p.fingerprint)),
      pending.binding.connection?.auth === 'password' && h('p', null, t('passwordTrust')),
      h('div', { className: 'dsr-actions' }, button(t('trust'), () => model.confirm(), { disabled: busy, className: 'dsr-primary' }),
        button(t('reject'), () => model.reject(), { disabled: busy })))
  }
  function Form({ state, model, t, renderFactorySlot, externalBusy = false, onCancel, autoFocus = true, showCancel = true }) {
    const d = state.form, busy = !!state.busy || externalBusy
    const [picking, setPicking] = React.useState(false)
    const pickerRef = React.useRef(null)
    const formId = React.useId()
    const existing = state.rows.find(row => row.id === d.id)
    const localRows = d.kind === 'local' ? state.rows.filter(row => !row.binding && !row.error) : []
    const wholeFilesystem = d.root.trim().startsWith('/') && d.root.trim().split('/').every(part => !part || part === '.')
    const workspaceName = row => row.name && row.name !== row.directory ? `${row.name} · ${row.directory}` : row.directory
    function labeled(key, label, control, hint, wide = false) {
      const id = `${formId}-${key}`
      const hintId = hint ? `${id}-hint` : undefined
      return h('div', { className: `dsr-field${wide ? ' dsr-wide' : ''}` },
        h('label', { htmlFor: id }, t(label)), control({ id, 'aria-describedby': hintId }),
        hint && h('span', { id: hintId, className: 'dsr-hint' }, t(hint)))
    }
    function field(key, label, { hint, wide = false, ...props } = {}) {
      return labeled(key, label, ids => h('input', {
        ...ids, value: d[key], disabled: busy, name: key, autoComplete: 'off', spellCheck: false, ...props,
        onChange: e => model.field(key, e.target.value),
      }), hint, wide)
    }
    function choice(key, label, options, wide, hint) {
      return labeled(key, label, ids => h('select', {
        ...ids, value: d[key], disabled: busy, required: key === 'id',
        onChange: e => key === 'reuseFrom' ? model.reuse(e.target.value) : model.field(key, e.target.value),
      }, options.map(([value, text]) => h('option', { key: value, value }, text))), hint, wide)
    }
    function group(label, ...fields) {
      return h('fieldset', { className: 'dsr-form-group' }, h('legend', null, t(label)), h('div', { className: 'dsr-rows' }, ...fields))
    }
    const keepingPassword = canKeepPassword(d)
    return h('form', { noValidate: true, className: 'dsr-form', onSubmit: e => {
      e.preventDefault()
      if (!busy && !state.pending && !e.nativeEvent?.isComposing) void model.submit('save')
    } },
      group('workspaceSetup',
        d.kind === 'remote' && field('name', 'name', { hint: 'nameHint', placeholder: 'site-ops', required: true, wide: true, autoFocus }),
        d.kind === 'local' && h('div', { className: 'dsr-wide dsr-workspace-field' },
          choice('id', 'workspace', [['', t('choose')], ...localRows.map(row => [row.id, workspaceName(row)])], true, localRows.length ? undefined : 'noLocal'),
          typeof renderFactorySlot === 'function' && button(t('pick'), () => setPicking(true), { ref: pickerRef, disabled: busy, 'aria-haspopup': 'dialog' }),
          typeof renderFactorySlot === 'function' && renderFactorySlot('workspace.picker', { open: picking, anchorRef: pickerRef, selectedId: d.id || undefined,
            onPick: id => { setPicking(false); void model.choose(id) }, onClose: () => setPicking(false) })),
        d.kind === 'local' && choice('mode', 'mode', [['deploy', t('deployMode')], ['remote', t('remoteMode')]], false),
        d.kind === 'local' && choice('reuseFrom', 'reuse', [['', t('reuseNone')], ...state.rows.filter(row => row.binding && !row.error).map(row => [row.id, workspaceName(row)])], true, 'reuseHint'),
        d.kind === 'edit' && h('div', { className: 'dsr-wide dsr-field' }, t('workspace'), h('code', { className: 'dsr-path' }, existing?.directory || d.id))),
      group('connection',
        choice('method', 'connection', [['direct', t('direct')], ['alias', t('alias')]], false),
        field('host', d.method === 'alias' ? 'aliasField' : 'host', { required: true, placeholder: d.method === 'alias' ? 'staging-web' : 'staging.example.com', hint: d.method === 'alias' ? 'aliasHint' : null }),
        d.method === 'direct' && choice('auth', 'auth', [['key', t('keyAuth')], ['password', t('passwordAuth')]], true),
        d.method === 'direct' && field('user', d.auth === 'password' ? 'passwordUser' : 'user', { required: d.auth === 'password', placeholder: d.auth === 'password' ? 'deploy' : t('userHint') }),
        d.method === 'direct' && field('port', 'port', { type: 'number', min: 1, max: 65535, placeholder: '22' }),
        d.method === 'direct' && d.auth !== 'password' && field('key', 'key', { wide: true, placeholder: '~/.ssh/id_ed25519', hint: 'keyHint' }),
        d.method === 'direct' && d.auth === 'password' && labeled('password', 'password', ids => h('input', {
          ...ids, type: 'password', key: model.passwordInputKey(), defaultValue: '', required: !keepingPassword && !d.reuseFrom,
          disabled: busy, autoComplete: 'off', spellCheck: false, onChange: e => model.password(e.target.value),
        }), keepingPassword ? 'keepPassword' : 'passwordHint', true)),
      group('directorySetup',
        h('label', { className: 'dsr-wide' },
          h('input', { type: 'checkbox', checked: d.allowExec, disabled: busy, onChange: e => model.field('allowExec', e.target.checked) }),
          ' ', t('execLabel'), h('p', { className: 'dsr-hint' }, t('execHint'))),
        field('root', 'root', { wide: true, required: true, hint: d.mode === 'deploy' ? 'deployRootHint' : wholeFilesystem ? 'rootAll' : 'remoteRootHint', placeholder: d.mode === 'deploy' ? '/srv/site-deploy' : '/srv/site' }),
        d.mode === 'deploy' && field('source', 'source', { hint: 'sourceHint', placeholder: 'dist', required: true }),
        field('service', 'service', { hint: 'serviceHint', placeholder: 'site.service', wide: d.mode !== 'deploy' })),
      h(Trust, { pending: state.pending, busy, model, t }), h(Feedback, { state, model, t, externalBusy }),
      h('div', { className: 'dsr-buttons' }, h('button', { className: 'dsr-btn dsr-primary', type: 'submit', disabled: busy || !!state.pending },
        t(state.busy === 'save' ? 'saving' : state.busy === 'trust' ? 'busyTrust' : d.kind === 'remote' ? 'create' : 'save')),
      button(t(state.busy === 'test' ? 'testing' : 'test'), () => model.submit('test'), { disabled: busy || !!state.pending }), showCancel && button(t('cancel'), () => (onCancel || model.back)(), { disabled: busy })))
  }
  function targetLabel(binding) {
    const { host, remoteRoot, connection } = binding
    const name = host.includes(':') ? `[${host}]` : host
    const user = connection?.user ? `${connection.user}@` : ''
    const port = connection?.port && connection.port !== 22 ? `:${connection.port}` : ''
    return `${user}${name}${port} · ${remoteRoot}`
  }
  function Board({ state, model, t, onBegin, externalBusy = false, showChoices = true, headingRef }) {
    const rows = state.rows.filter(w => w.binding || w.error)
    const disabled = !!state.busy || !state.loaded || externalBusy
    const confirmCancel = React.useRef(null)
    const restoringFocus = React.useRef(false)
    React.useEffect(() => {
      if (!headingRef) return
      if (state.remove) {
        confirmCancel.current?.focus()
        restoringFocus.current = true
      } else if (restoringFocus.current) {
        headingRef.current?.focus()
        restoringFocus.current = false
      }
    }, [state.remove, headingRef])
    const progress = { open: 'opening', unbind: 'removing', forget: 'removing' }[state.busy]
    return h(React.Fragment, null, h(Feedback, { state, model, t, externalBusy }),
      progress && h('p', { className: 'dsr-hint', role: 'status' }, t(progress)),
      showChoices && h('div', { className: 'dsr-choices' }, button(t('local'), () => (onBegin ? onBegin('local') : model.begin('local')), { className: 'dsr-primary', disabled }),
        button(t('remote'), () => (onBegin ? onBegin('remote') : model.begin('remote')), { disabled })),
      showChoices && h('h2', { className: 'dsr-section' }, t('list')), !state.loaded && !state.notice && h('p', { className: 'dsr-hint', role: 'status' }, t('refreshing')),
      state.loaded && !rows.length && h('p', { className: 'dsr-empty' }, t(showChoices ? 'empty' : 'manageEmpty')),
      h('ul', { className: 'dsr-list', 'aria-label': t('list') }, rows.map(row => {
        const pendingRemoval = state.remove?.id === row.id
        const title = row.binding ? 'unbindTitle' : 'forgetTitle'
        const hint = row.binding ? 'unbindHint' : 'forgetHint'
        const canForget = !row.binding && row.stale && typeof row.expected === 'string'
        return h('li', { key: row.id, className: 'dsr-row' },
          h('div', { className: 'dsr-id' }, h('strong', { className: 'dsr-name' }, row.name || row.directory), row.binding && h('span', { className: 'dsr-type' }, t(row.binding.mode === 'deploy' ? 'deployType' : 'remoteType')),
            row.binding && h('div', { className: 'dsr-identity' }, targetLabel(row.binding)),
            h('code', { className: 'dsr-path' }, row.directory), row.error && h('div', { role: 'alert', className: 'dsr-error' }, `${t('recordError')} · ${row.error}`)),
          !pendingRemoval && h('div', { className: 'dsr-actions' }, row.binding && button(t('open'), () => model.open(row), { disabled }), row.binding && button(t('edit'), () => (onBegin ? onBegin('edit', row) : model.begin('edit', row)), { disabled }),
            row.binding ? button(t('unbind'), () => model.askRemove(row), { disabled }) : canForget && button(t('forget'), () => model.askRemove(row), { disabled, className: 'dsr-danger' })),
          pendingRemoval && (row.binding || canForget) && h('div', { className: 'dsr-callout', role: 'group', 'aria-label': t(title) }, h('strong', null, t(title)),
            h('p', null, t(hint)), h('div', { className: 'dsr-actions' }, button(t(canForget ? 'forget' : 'unbind'), canForget ? model.forget : model.unbind, { disabled, className: 'dsr-danger' }),
              button(t('cancel'), () => model.askRemove(null), { disabled, ref: confirmCancel }))))
      })))
  }
  function cleanTerminalText(value) {
    return value.replace(/\u001b\][\s\S]*?(?:\u0007|\u001b\\)/g, '')
      .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
      .replace(/\u001b[()][0-2A-Z]/g, '')
      .replace(/\u001b./g, '')
      .replace(/\r/g, '')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
  }

  function createTerminalModel(workspaceCall = request, terminalCall = terminalRequest, fixedWorkspaceId = '', t = key => en[key]) {
    const historyLimit = 256 * 1024
    const marker = `\n[${t('outputTruncated')}]\n`
    let state = { rows: [], loaded: false, busy: '', workspaceId: '', input: '', session: null, connected: null, output: '', cursor: 0, notice: null }
    let active
    let pollTimer
    let pollController
    const listeners = new Set()
    function set(patch) {
      state = { ...state, ...patch }
      for (const notify of listeners) notify()
    }
    function stopPolling() {
      if (pollTimer !== undefined) clearInterval(pollTimer)
      pollTimer = undefined
      pollController?.abort()
      pollController = undefined
    }
    function append(reply, connected = state.connected) {
      if (!reply || typeof reply !== 'object' || !Number.isSafeInteger(reply.cursor) || reply.cursor < 0 ||
        !['running', 'exited', 'failed'].includes(reply.status) || typeof reply.sessionId !== 'string' || !reply.sessionId) throw problem('terminalError')
      if (state.session?.sessionId && state.session.sessionId !== reply.sessionId) throw problem('terminalError')
      const replyCursor = reply.cursor
      if (replyCursor < state.cursor) return
      const fresh = replyCursor > state.cursor
      if (!fresh && state.session?.status === reply.status) return
      let output = state.output
      if (fresh && reply.truncated) output += marker
      if (fresh && typeof reply.output === 'string') output += cleanTerminalText(reply.output)
      if (output.length > historyLimit) {
        let start = output.length - historyLimit + marker.length
        if (/[\udc00-\udfff]/.test(output[start])) start++
        output = marker + output.slice(start)
      }
      set({ session: { sessionId: reply.sessionId, status: reply.status }, connected, cursor: replyCursor, output })
      if (reply.status !== 'running') stopPolling()
    }
    async function poll() {
      if (pollController || active || state.session?.status !== 'running') return
      const controller = new AbortController()
      pollController = controller
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60000)])
        const reply = await terminalCall('read', { sessionId: state.session.sessionId, after: state.cursor }, signal)
        if (!controller.signal.aborted) append(reply)
      } catch (error) {
        if (!controller.signal.aborted && error.name !== 'TimeoutError') {
          stopPolling()
          set({ session: { ...state.session, status: 'failed' }, notice: feedback(error.remoteCode === 'session-not-found' ? 'terminalFailed' : 'terminalError', errorMessage(error), 'error') })
        }
      } finally {
        if (pollController === controller) pollController = undefined
      }
    }
    function startPolling() {
      stopPolling()
      pollTimer = setInterval(() => { void poll() }, 700)
    }
    async function run(busy, action) {
      if (active) return
      // Input and read both return all output since the supplied cursor.
      // An older read must not append an overlapping range while input is in flight.
      pollController?.abort()
      pollController = undefined
      const life = new AbortController()
      active = life
      set({ busy, notice: null })
      try {
        await action(life.signal)
      } catch (error) {
        if (!life.signal.aborted) set({ notice: feedback(error?.uiKey || 'terminalError', errorMessage(error), 'error') })
      } finally {
        if (active === life) { active = undefined; set({ busy: '' }) }
      }
    }
    const release = sessionId => terminalCall('close', { sessionId }, AbortSignal.timeout(6500))
    return {
      snapshot: () => state,
      subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
      async load() {
        await run('load', async signal => {
          let reply
          try {
            reply = await workspaceCall('workspaces', undefined, signal)
            signal.throwIfAborted()
            if (!Array.isArray(reply?.workspaces)) throw problem('invalidResponse')
          } catch (error) {
            signal.throwIfAborted()
            set({ rows: [], workspaceId: '', loaded: false })
            throw problem('terminalOffline', errorMessage(error))
          }
          const rows = reply.workspaces.filter(row => row?.binding && !row.error && (!fixedWorkspaceId || row.id === fixedWorkspaceId))
          const workspaceId = rows.find(row => row.id === (fixedWorkspaceId || state.workspaceId))?.id ?? ''
          set({ rows, loaded: true, workspaceId })
        })
      },
      select(id) {
        if (active || state.session || !state.rows.some(row => row.id === id)) return
        set({ workspaceId: id, notice: null })
      },
      open() {
        if (!state.workspaceId || state.session || active) return
        const row = state.rows.find(row => row.id === state.workspaceId)
        if (!row) return
        return run('open', async signal => {
          const reply = await terminalCall('open', { id: row.id, expected: row.binding }, signal)
          if (signal.aborted) {
            if (reply?.sessionId) await release(reply.sessionId)
            return
          }
          append(reply, row.binding)
          if (reply.status === 'running') startPolling()
        })
      },
      send(text) {
        if (!state.session || state.session.status !== 'running' || active || typeof text !== 'string' || !text) return
        return run('input', async signal => {
          const reply = await terminalCall('input', { sessionId: state.session.sessionId, data: text, after: state.cursor }, signal)
          signal.throwIfAborted()
          append(reply)
        })
      },
      setInput(input) { if (!active && typeof input === 'string') set({ input }) },
      submit() {
        const input = state.input
        if (!input.trim() || state.busy || !state.session) return
        set({ input: '' })
        return this.send(`${input}\r`)
      },
      interrupt() { return this.send('\u0003') },
      clear() { set({ output: '' }) },
      close() {
        const session = state.session
        if (!session || active) return
        return run('close', async signal => {
          await release(session.sessionId)
          signal.throwIfAborted()
          stopPolling()
          set({ session: null, connected: null, input: '', output: '', cursor: 0 })
        })
      },
      stop() {
        stopPolling()
        active?.abort()
        active = undefined
        const { session, busy } = state
        state = { ...state, busy: '', session: null, connected: null, input: '', output: '', cursor: 0 }
        if (session && busy !== 'close') void release(session.sessionId).catch(() => {})
      },
    }
  }

  const terminalCss = `.dsr-terminal-page{height:100%;min-height:0;box-sizing:border-box;padding:20px clamp(16px,3vw,32px) 24px;display:flex;flex-direction:column;gap:12px;color:var(--dsw-alias-label-primary);font:inherit}.dsr-terminal-content{width:min(1100px,100%);margin:0 auto;display:flex;flex-direction:column;gap:12px;min-height:0;flex:1}.dsr-terminal-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.dsr-terminal-heading{margin:0;font:inherit;font-size:22px;font-weight:600}.dsr-terminal-sub{margin:4px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.5}.dsr-terminal-controls{display:flex;gap:8px;align-items:end;flex-wrap:wrap}.dsr-terminal-select{min-width:min(420px,100%);height:36px;padding:5px 9px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);font:inherit}.dsr-terminal-screen{flex:1;min-height:260px;margin:0;padding:14px 16px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:13px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace}.dsr-terminal-form{display:flex;gap:8px;flex-wrap:wrap}.dsr-terminal-input{flex:1;min-width:0;height:38px;padding:6px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);font:13px ui-monospace,SFMono-Regular,Consolas,monospace}.dsr-terminal-btn{min-height:36px;padding:6px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);font:inherit;cursor:pointer}.dsr-terminal-btn:disabled,.dsr-terminal-input:disabled,.dsr-terminal-select:disabled{opacity:.5;cursor:default}.dsr-terminal-primary{background:var(--dsw-alias-state-business-primary);border-color:transparent;color:var(--dsw-alias-label-on-color,var(--dsw-alias-bg-layer-2))}.dsr-terminal-error{color:var(--dsw-alias-state-error-primary);font-size:13px;overflow-wrap:anywhere}.dsr-terminal-status{color:var(--dsw-alias-label-secondary);font-size:12px}@media(max-width:620px){.dsr-terminal-page{padding-left:12px;padding-right:12px}.dsr-terminal-screen{min-height:220px}.dsr-terminal-form{flex-wrap:wrap}.dsr-terminal-input{flex-basis:100%}}@media(pointer:coarse){.dsr-terminal-input,.dsr-terminal-select{font-size:16px}}`

  function createWorkspaceSource(ctx, sessionId) {
    let value = null
    const listeners = new Set()
    let target, pending
    let stops = []
    const publish = next => {
      if (value === next) return
      value = next
      for (const listener of [...listeners]) listener()
    }
    const refresh = async (force = false) => {
      const cwd = ctx.sessions.list.getSnapshot().items.find(row => row.sessionId === sessionId)?.cwd
      const workspaces = ctx.workspaces.list.getSnapshot().items
      const workspace = workspaces.find(row => row.sessionIds?.includes(sessionId))
        ?? (typeof cwd === 'string' ? workspaces.find(row => !row.sessionIds && row.path === cwd) : undefined)
      if (!force && target === workspace?.workspaceId && (pending || value?.binding)) return
      pending?.abort()
      if (target !== workspace?.workspaceId) publish(null)
      target = workspace?.workspaceId
      if (!workspace) return
      const controller = new AbortController()
      pending = controller
      try {
        const catalog = await request('workspaces', undefined, controller.signal)
        if (controller.signal.aborted) return
        const row = catalog.workspaces?.find(item => item.id === workspace.workspaceId)
        publish(row?.binding && !row.error ? { ...row, id: row.id || workspace.workspaceId } : null)
      } catch {
        if (!controller.signal.aborted) publish({ unavailable: true })
      } finally {
        if (pending === controller) pending = undefined
      }
    }
    const changed = id => { if (target === id) void refresh(true) }
    return {
      getSnapshot: () => value,
      retry: () => refresh(true),
      subscribe(listener) {
        listeners.add(listener)
        if (listeners.size === 1) {
          bindingListeners.add(changed)
          stops = [ctx.sessions.list, ctx.workspaces.list].map(source => source.subscribe?.(() => { void refresh() }))
          void refresh(true)
        }
        return () => {
          listeners.delete(listener)
          if (listeners.size) return
          bindingListeners.delete(changed)
          pending?.abort()
          for (const stop of stops) stop?.()
        }
      },
    }
  }

  function SshTerminalGuide({ t, useTabInfo, workspaceSource }) {
    const { tab } = useTabInfo()
    const workspace = React.useSyncExternalStore(workspaceSource.subscribe, workspaceSource.getSnapshot, workspaceSource.getSnapshot)
    if (workspace?.unavailable) return button(`${t('terminalTitle')} · ${t('retry')}`, workspaceSource.retry, { title: t('terminalOffline') })
    const manage = button(t('chooserTitle'), () => {
      tab.actions.openTab('dsh-ssh-terminal', { replaceTab: true, params: { manage: 'yes' } })
      tab.actions.close()
    }, { className: 'dsr-terminal-guide' })
    if (!workspace?.binding) return manage
    return h(React.Fragment, null, manage, terminalButton(tab, workspace, t))
  }

  function terminalButton(tab, workspace, t) {
    return h('button', {
      type: 'button', className: 'dsr-terminal-guide', 'aria-label': t('terminalTitle'),
      onClick: () => { tab.actions.openTab('dsh-ssh-terminal', { replaceTab: true, params: { workspaceId: workspace.id } }); tab.actions.close() },
    }, h(Icon, { size: 24 }), h('span', null, t('terminalTitle')))
  }

  function TerminalPage({ t, useTabInfo }) {
    const { tab } = useTabInfo()
    const workspaceId = typeof tab.navigation.params?.workspaceId === 'string' ? tab.navigation.params.workspaceId : ''
    const model = React.useMemo(() => createTerminalModel(request, terminalRequest, workspaceId, t), [workspaceId, t])
    const state = React.useSyncExternalStore(model.subscribe, model.snapshot)
    const screenRef = React.useRef(null)
    const followScreen = React.useRef(true)
    React.useEffect(() => {
      if (!workspaceId) return model.stop
      let alive = true
      void model.load().then(() => {
        if (alive && model.snapshot().workspaceId && !model.snapshot().session) void model.open()
      })
      return () => {
        alive = false
        model.stop()
      }
    }, [model, workspaceId])
    React.useEffect(() => {
      const screen = screenRef.current
      if (screen && followScreen.current) screen.scrollTop = screen.scrollHeight
    }, [state.output])
    if (!workspaceId) return null
    const session = state.session
    const selected = state.rows.find(row => row.id === state.workspaceId)
    const disabled = !!state.busy
    return h('main', { className: 'dsr-terminal-page', 'aria-label': t('terminalTitle') }, h('style', null, terminalCss), h('div', { className: 'dsr-terminal-content' },
      h('header', { className: 'dsr-terminal-top' }, h('div', null, h('h1', { className: 'dsr-terminal-heading' }, t('terminalTitle')), h('p', { className: 'dsr-terminal-sub' }, t('terminalIntro'))),
        button(t(state.busy === 'load' ? 'refreshing' : 'terminalRefresh'), () => model.load(), { disabled })),
      !session ? button(t(state.busy === 'open' ? 'terminalConnecting' : 'terminalConnect'), () => model.open(), { className: 'dsr-terminal-btn dsr-terminal-primary', disabled: disabled || !state.workspaceId }) :
        button(t('terminalDisconnect'), () => model.close(), { className: 'dsr-terminal-btn', disabled }),
      !state.loaded && !state.notice && h('p', { className: 'dsr-terminal-status', role: 'status' }, t('refreshing')),
      state.loaded && !session && !state.rows.length && h('p', { className: 'dsr-terminal-status' }, t('terminalEmpty')),
      selected && !session && h('p', { className: 'dsr-terminal-status' }, targetLabel(selected.binding)),
      session && h('div', { className: 'dsr-terminal-status', role: 'status' }, session.status === 'running' ? `${t('terminalReady')} · ${targetLabel(state.connected)}` : session.status === 'failed' ? t('terminalFailed') : t('terminalExited')),
      state.loaded && session?.status === 'running' && JSON.stringify(selected?.binding) !== JSON.stringify(state.connected) && h('p', { className: 'dsr-terminal-error', role: 'alert' }, t('bindingChanged')),
      h('pre', { ref: screenRef, className: 'dsr-terminal-screen', role: 'log', tabIndex: 0, 'aria-label': t('terminalTitle'), onScroll: e => { const element = e.currentTarget; followScreen.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24 } }, state.output || (session ? '' : t('terminalHint'))),
      h('form', { className: 'dsr-terminal-form', onSubmit: e => { e.preventDefault(); void model.submit() } }, h('input', { className: 'dsr-terminal-input', value: state.input, disabled: !session || session.status !== 'running' || disabled, placeholder: t('terminalPlaceholder'), autoComplete: 'off', spellCheck: false, onChange: e => model.setInput(e.target.value), 'aria-label': t('terminalPlaceholder') }),
        button(t('terminalSend'), () => model.submit(), { className: 'dsr-terminal-btn dsr-terminal-primary', disabled: !session || session.status !== 'running' || disabled || !state.input.trim() }),
        button(t('terminalInterrupt'), () => model.interrupt(), { className: 'dsr-terminal-btn', disabled: !session || session.status !== 'running' || disabled }),
        button(t('terminalClear'), () => model.clear(), { className: 'dsr-terminal-btn', disabled: !state.output })),
      state.notice && h('p', { className: 'dsr-terminal-error', role: 'alert' }, h('strong', null, t(state.notice.key)), state.notice.detail && ` · ${state.notice.detail}`)))
  }

  function ChoiceCard({ title, description, onClick, disabled, buttonRef }) {
    const id = React.useId()
    return h('li', null, button([
      h('span', { key: 'text', className: 'dsr-card-copy' },
        h('span', { id: `${id}-title`, className: 'dsr-card-title' }, title),
        h('span', { id: `${id}-description`, className: 'dsr-card-description' }, description)),
      h('span', { key: 'chevron', className: 'dsr-chevron', 'aria-hidden': true }),
    ], onClick, {
      className: 'dsr-card', disabled, ref: buttonRef,
      'aria-labelledby': `${id}-title`, 'aria-describedby': `${id}-description`,
    }))
  }

  function DedicatedSshChooser({ state, model, t, externalBusy, renderFactorySlot }) {
    const [managing, setManaging] = React.useState(false)
    const heading = React.useRef(null)
    const localCard = React.useRef(null)
    const remoteCard = React.useRef(null)
    const manageButton = React.useRef(null)
    const returnFocus = React.useRef(null)
    const kind = state.form?.kind
    const screen = kind || (managing ? 'manage' : 'actions')
    const disabled = !!state.busy || externalBusy

    React.useEffect(() => {
      if (screen !== 'actions') heading.current?.focus()
    }, [screen])
    React.useEffect(() => {
      if (screen !== 'actions' || disabled || !state.loaded) return
      const target = returnFocus.current?.current
      if (target?.disabled) manageButton.current?.focus()
      else target?.focus()
      returnFocus.current = null
    }, [screen, disabled, state.loaded])

    function begin(kind, trigger) {
      returnFocus.current = trigger
      model.begin(kind)
    }
    function back() {
      if (state.loaded) model.back()
      if (kind !== 'edit') setManaging(false)
    }
    function manage() {
      returnFocus.current = manageButton
      if (state.loaded) model.back()
      setManaging(true)
    }
    const reload = button(t(state.busy === 'refresh' ? 'refreshing' : state.loaded ? 'refresh' : 'retry'), () => model.load(), { disabled })
    const backButton = (label) => button(t(label), back, { disabled, className: 'dsr-back' })
    function header(label, intro, actions) {
      return h('header', { className: 'dsr-subheader' },
        h('h2', { className: 'dsr-subhead', ref: heading, tabIndex: -1 }, t(label)),
        intro && h('p', { className: 'dsr-sub' }, t(intro)), actions)
    }

    let content
    if (kind) {
      const title = kind === 'local' ? 'bindLocal' : kind === 'remote' ? 'createRemote' : 'edit'
      content = h(React.Fragment, null,
        backButton(kind === 'edit' ? 'back' : 'backToActions'),
        header(title, kind === 'local' ? 'bindLocalIntro' : `${kind}Intro`),
        h(Form, { state, model, t, externalBusy, autoFocus: false, showCancel: false, renderFactorySlot }))
    } else if (managing) {
      content = h(React.Fragment, null,
        backButton('backToActions'),
        header('manage', null, h('div', { className: 'dsr-actions' }, reload)),
        h(Board, { state, model, t, externalBusy, showChoices: false, headingRef: heading }))
    } else {
      const unavailable = !state.loaded || disabled
      const noLocal = typeof renderFactorySlot !== 'function' && state.loaded && !state.rows.some(row => !row.binding && !row.error)
      content = h(React.Fragment, null,
        h(Feedback, { state, model, t, externalBusy }),
        !state.loaded && (state.notice ? reload : h('p', { className: 'dsr-hint', role: 'status' }, t('refreshing'))),
        h('ul', { className: 'dsr-card-list' },
          h(ChoiceCard, { title: t('bindLocal'), description: t(noLocal ? 'noLocal' : 'bindLocalIntro'), buttonRef: localCard,
            onClick: () => begin('local', localCard), disabled: unavailable || noLocal }),
          h(ChoiceCard, { title: t('createRemote'), description: t('remoteChoiceIntro'), buttonRef: remoteCard,
            onClick: () => begin('remote', remoteCard), disabled: unavailable })),
        button(t('manage'), manage, { disabled, ref: manageButton, className: 'dsr-text-btn' }))
    }
    return h('div', { className: 'dsr-dedicated' }, h('style', null, css), content)
  }

  function SshChooser({ t, onPicked, onBusyChange, openWorkspace, busy: externalBusy = false, dedicated = false, ...props }) {
    const picked = React.useRef(onPicked)
    picked.current = onPicked
    const model = React.useMemo(() => createModel(request, openWorkspace, path => picked.current?.(path)), [openWorkspace])
    const state = React.useSyncExternalStore(model.subscribe, model.snapshot)
    const lockNavigation = dedicated && !!state.busy && state.busy !== 'refresh'
    React.useLayoutEffect(() => {
      if (!lockNavigation || !onBusyChange) return
      onBusyChange(true)
      return () => onBusyChange(false)
    }, [lockNavigation, onBusyChange])
    React.useEffect(() => { void model.load(); return model.stop }, [model])
    return h(dedicated ? DedicatedSshChooser : LegacySshChooser, { ...props, state, model, t, externalBusy })
  }

  function LegacySshChooser({ state, model, t, onBack, onCancel, externalBusy, inline = false }) {
    const [view, setView] = React.useState('create')
    React.useEffect(() => {
      if (view === 'create' && state.loaded && !state.form && !state.result && !externalBusy) model.begin('remote')
    }, [model, state.loaded, state.form, state.result, externalBusy, view])
    const disabled = !!state.busy || externalBusy
    const managing = view === 'manage'
    const manage = () => { model.back(); setView('manage') }
    const create = () => { model.back(); setView('create') }
    const refresh = button(t(state.busy === 'refresh' ? 'refreshing' : 'refresh'), () => model.load(), { disabled })
    const switchView = managing ? button(t('backToCreate'), create, { disabled }) : button(t('manage'), manage, { disabled })
    const screen = (title, intro, ...content) => inline
      ? h('div', { className: 'dsr-inline' }, h('style', null, css),
        h('div', { className: 'dsr-actions dsr-inline-actions' }, switchView, managing && refresh),
        !managing && state.form && state.form.kind !== 'remote' && h('h3', { className: 'dsr-section' }, t(title)),
        ...content)
      : h('main', { className: 'dsr-page', 'aria-label': t(title) }, h('style', null, css), h('div', { className: 'dsr-content' },
        h('header', { className: 'dsr-top' }, h('div', null, h('h1', { className: 'dsr-heading' }, t(title)), h('p', { className: 'dsr-sub' }, t(intro))),
          managing && h('div', { className: 'dsr-actions' }, switchView, refresh)),
        ...content))
    if (managing) return screen('manage', 'intro',
      h(Board, { state, model, t, externalBusy, onBegin: (kind, row) => { model.begin(kind, row); setView('create') } }))
    const navigation = !inline && h('div', { className: 'dsr-buttons' },
      switchView,
      button(t('back'), onBack, { disabled }),
      !state.form && button(t('cancel'), onCancel, { disabled }))
    if (!state.form) return screen('remote', 'remoteIntro',
      !state.loaded && !state.notice && h('p', { className: 'dsr-hint', role: 'status' }, t('refreshing')),
      state.notice && h(Feedback, { state, model, t }),
      !state.loaded && state.notice && button(t('retry'), () => model.load(), { disabled }),
      navigation)
    const kind = state.form.kind
    return screen(kind, `${kind}Intro`,
      h(Form, { state, model, t, externalBusy, autoFocus: !inline, showCancel: !inline, onCancel: kind === 'remote' ? onCancel : manage }),
      navigation)
  }
  return {
    inject: ['locale', 'uiWorkspace', 'workspaces'],
    createModel,
    createTerminalModel,
    apply(ctx) {
      ctx.effect(() => ctx.locale.register(namespace, { zh, en }), 'dsh-ssh: workspace manager translations')
      const t = ctx.locale.bind(namespace)
      const openWorkspace = (id, signal) => enter(ctx, id, signal)

      ctx.inject(['workspaceChooser'], chooser => {
        chooser.effect(() => chooser.workspaceChooser.register({
          id: 'ssh',
          label: () => t('chooserTitle'),
          description: () => t('chooserDescription'),
          order: 30,
          render: props => h(SshChooser, { ...props, t, openWorkspace }),
          renderInline: props => h(SshChooser, { ...props, t, openWorkspace, inline: true }),
        }), 'dsh-ssh: SSH chooser provider')
      })

      // The chooser must remain available if the optional sidebar is absent or fails to start.
      ctx.inject(['slots', 'sessions', 'sidebarRightTabs'], function sshSidebar(sidebar) {
        sidebar.effect(function* () {
          // Roll back the tab type if either slot fails to register.
          yield sidebar.sidebarRightTabs.register({
            id: terminalPanel,
            kind: 'dsh-ssh-terminal',
            multiple: true,
            priority: 'extension',
            keepMounted: true,
            title: () => t('terminalTitle'),
            guide: [{ id: 'open', order: 21, title: () => t('terminalTitle'), description: () => t('terminalIntro'), icon: Icon }],
          })
          yield sidebar.slots.inject('sidebar.right.pane.tab', () => sidebar.slots.register({
            name: 'sidebar.right.pane.tab', key: terminalPanel, locale: namespace,
          }, function SshPage(props) {
            const { tab } = props.useTabInfo()
            return tab.navigation.params?.manage === 'yes'
              ? h(SshChooser, { t: props.t, openWorkspace, dedicated: true })
              : h(TerminalPage, props)
          }))
          yield sidebar.slots.inject('sidebar.right.tab.guide.entry', () => sidebar.slots.register({
            name: 'sidebar.right.tab.guide.entry', key: terminalPanel, locale: namespace,
            inject: sessionId => ({ workspaceSource: createWorkspaceSource(sidebar, sessionId) }),
          }, SshTerminalGuide))
        }, 'dsh-ssh: right sidebar terminal')
      })
    },
  }
})(require) },
})
