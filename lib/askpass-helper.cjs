'use strict'

const fs = require('node:fs')
const net = require('node:net')
const { spawnSync } = require('node:child_process')

const child = process.env.DSH_SSH_ASKPASS_CHILD === '1'
if (!child) {
  const prompt = process.argv.slice(1).join(' ')
  const askpassPrompt = String(process.env.SSH_ASKPASS_PROMPT || '').toLowerCase()
  if (!/password:\s*$/i.test(prompt) || askpassPrompt === 'confirm' || askpassPrompt === 'none') process.exit(1)
  const env = { ...process.env, NODE_OPTIONS: '', DSH_SSH_ASKPASS_CHILD: '1' }
  const result = spawnSync(process.execPath, [__filename], {
    env,
    stdio: ['ignore', 'inherit', 'ignore'],
    timeout: 6000,
    windowsHide: true,
  })
  process.exit(result.status === null ? 1 : result.status)
}

const endpoint = process.env.DSH_SSH_ASKPASS_SOCKET
const token = process.env.DSH_SSH_ASKPASS_TOKEN
if (typeof endpoint !== 'string' || !endpoint || typeof token !== 'string' || !token) process.exit(1)

let done = false
const chunks = []
const socket = net.createConnection(endpoint)
socket.setTimeout(6000, () => socket.destroy())
socket.once('connect', () => socket.write(`${token}\n`))
socket.on('data', chunk => chunks.push(Buffer.from(chunk)))
socket.once('end', () => {
  if (done) return
  done = true
  const answer = Buffer.concat(chunks)
  if (answer.length === 0) { process.exit(1); return }
  fs.writeSync(1, answer)
  answer.fill(0)
  process.exit(0)
})
socket.once('error', () => { if (!done) { done = true; process.exit(1) } })
socket.once('close', () => { if (!done) { done = true; process.exit(1) } })
