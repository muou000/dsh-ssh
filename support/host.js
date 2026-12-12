import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export async function fixture(t) {
  const previous = process.env.DSH_SSH_DATA_DIR
  const root = await mkdtemp(join(tmpdir(), 'dsh-ssh-test-'))
  const disposers = []
  t.after(async () => {
    for (const dispose of disposers.reverse()) await dispose()
    if (previous === undefined) delete process.env.DSH_SSH_DATA_DIR
    else process.env.DSH_SSH_DATA_DIR = previous
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
  })
  process.env.DSH_SSH_DATA_DIR = join(root, 'data')
  const entries = new Map()
  const handlers = new Map()
  const ctx = {
    effect(install) { disposers.push(install()) },
    connection: { fetch: { register(route) { handlers.set(route.path, route.fetch) } } },
    workspaceRegistry: {
      get: id => entries.get(id),
      list: () => [...entries.values()],
      create(path, title) {
        const row = { id: title, title, path }
        entries.set(row.id, row)
        return row
      },
    },
  }
  async function project(name) {
    const path = join(root, name)
    await mkdir(path)
    return ctx.workspaceRegistry.create(await realpath(path), name)
  }
  async function call(route, body, signal) {
    const path = `/api/dsh-ssh/${route}`
    const response = await handlers.get(path)(new Request(`http://localhost${path}`, {
      method: body === undefined ? 'GET' : 'POST', signal,
      headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }))
    return { status: response.status, data: await response.json() }
  }
  return { ctx, call, project, root }
}
