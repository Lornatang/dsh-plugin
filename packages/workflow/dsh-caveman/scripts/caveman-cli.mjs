#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { constants } from 'node:os'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const cli = join(dirname(createRequire(import.meta.url).resolve('@caveman-ai/cli/package.json')), 'dist', 'index.js')
const args = process.argv.slice(2)
const startBundled = args[0] === 'start' && !process.env.CAVEMAN_PROXY_BIN
let proxyBinary
if ((args[0] === 'learn' || startBundled) && !['--help', '-h', 'help'].includes(args[1])) {
  try { proxyBinary = await (await import('./learn-binary.mjs')).resolveLearnBinary() }
  catch (error) {
    console.error(`dsh-caveman: ${error.message}`)
    if (args[0] === 'learn') process.exit(1)
  }
}
const direct = proxyBinary && args[0] === 'learn' && args[1] === 'locate'
const child = spawn(direct ? proxyBinary : process.execPath, direct ? args : [cli, ...args], {
  stdio: 'inherit', windowsHide: true,
  env: proxyBinary ? { ...process.env, CAVEMAN_PROXY_BIN: proxyBinary } : process.env,
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { if (child.exitCode === null && child.signalCode === null) child.kill(signal) })
}
child.once('error', error => {
  console.error(`dsh-caveman: could not start the CLI: ${error.message}`)
  process.exitCode = 1
})
child.once('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 128 + (constants.signals[signal] ?? 0) : 1)
})
