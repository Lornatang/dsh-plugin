import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)

export async function packBundle(root, temp, fixture) {
  const npm = process.env.npm_execpath || (process.platform === 'win32'
    ? join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js') : undefined)
  const args = ['pack', '--ignore-scripts', '--json', '--pack-destination', temp]
  if (fixture) args.push(fixture)
  const { stdout } = await exec(npm ? process.execPath : 'npm', npm ? [npm, ...args] : args,
    { cwd: root, timeout: 60000, maxBuffer: 4 * 1024 * 1024, windowsHide: true })
  // npm 11 returns an array, npm 12 can return an object keyed by package name.
  const [packed] = Object.values(JSON.parse(stdout))
  assert.ok(packed?.filename, 'npm pack did not return a filename')
  return join(temp, packed.filename)
}

export function createDshTest(temp, env, desktop) {
  const { DSH_TEST_INSTALL_DIR: install, DSH_TEST_HOST: host, DSH_TEST_EXECUTABLE: executable,
    DSH_TEST_BINARY: binary, DSH_TEST_CLI: cli, DSH_TEST_ENTRY: entry, DSH_TEST_VERSION: expected } = process.env
  let command = host || executable || binary
  const prefix = []
  if (!command && install) {
    // Windows npm shims need a shell. Run the package's declared CLI directly.
    const root = join(install, 'node_modules', '@deepseek-ai', 'dsh')
    const { bin } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    command = process.execPath
    prefix.push(join(root, bin.dsh))
  } else {
    const desktopEntry = cli || entry || (!command && desktop?.entry)
    command ||= desktop?.executable || 'dsh'
    if (desktopEntry) {
      prefix.push('--expose-internals', desktopEntry)
      env.ELECTRON_RUN_AS_NODE = '1'
    }
  }
  delete env.DSH_PROFILE
  const options = { cwd: temp, env, windowsHide: true }
  const run = (args, timeout = 240000) => exec(command, [...prefix, ...args],
    { ...options, timeout, maxBuffer: 4 * 1024 * 1024 })
  return {
    run,
    async version() {
      const version = (await run(['--version'], 30000)).stdout.trim()
      assert.ok(version, 'DSH did not report its version')
      if (expected) assert.equal(version, expected)
      return version
    },
    add: (profile, spec) => run(['plugin', '--profile', profile, 'add', spec, '--registry=https://registry.npmjs.org/']),
    start: args => spawn(command, [...prefix, ...args, '--no-open', '--port', '0'],
      { ...options, stdio: ['ignore', 'pipe', 'pipe'] }),
  }
}

export async function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null || !server.pid) return
  const closed = new Promise(resolve => server.once('close', resolve))
  const timer = setTimeout(() => server.kill('SIGKILL'), 5000)
  server.kill()
  try { await closed } finally { clearTimeout(timer) }
}
