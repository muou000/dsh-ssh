'use strict'

// OpenSSH invokes this helper before it decides whether to trust a host. Never
// write to stdout: a known_hosts line there would authorize the presented key.
const { writeFileSync } = require('node:fs')
const [file, reason, type, key] = process.argv.slice(2)
if (reason === 'HOSTNAME' && /^[\w@.-]+$/.test(type) && /^[A-Za-z0-9+/]+={0,2}$/.test(key) && key.length <= 16384) {
  writeFileSync(file, `${type} ${key}`, { flag: 'wx', mode: 0o600 })
}
