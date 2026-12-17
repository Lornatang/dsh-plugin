import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { probePath } from './dsh-bundle-probe.mjs'

const run = promisify(execFile)
const { name, version } = JSON.parse(await readFile('package.json', 'utf8'))
const executable = process.env.DSH_TEST_EXECUTABLE || process.env.DSH_TEST_BINARY || 'dsh'
const temp = await mkdtemp(join(tmpdir(), 'dsh-bundle-test-'))
const env = { ...process.env, HOME: join(temp, 'home'), DSH_HOME: join(temp, 'dsh-home'), DSH_BUNDLE_UNDER_TEST: name }
delete env.DSH_PROFILE

const dsh = args => run(executable, args, { env, cwd: temp, timeout: 240000, maxBuffer: 4 * 1024 * 1024 })
let server
let exited
let output = ''

try {
  await mkdir(env.HOME)
  const hostVersion = (await dsh(['--version'])).stdout.trim()
  assert.ok(hostVersion, 'DSH did not report a version')
  if (env.DSH_TEST_VERSION) assert.equal(hostVersion, env.DSH_TEST_VERSION)

  const packArgs = ['pack', '--ignore-scripts', '--json', '--pack-destination', temp]
  const { stdout } = process.env.npm_execpath
    ? await run(process.execPath, [process.env.npm_execpath, ...packArgs], { timeout: 60000 })
    : await run('npm', packArgs, { timeout: 60000 })
  const [{ filename }] = JSON.parse(stdout)
  await dsh(['plugin', '--profile', 'web', 'add', join(temp, filename), '--registry=https://registry.npmjs.org/'])
  const installed = JSON.parse(await readFile(join(env.DSH_HOME, 'profiles', 'web', 'node_modules', name, 'package.json'), 'utf8'))
  assert.equal(installed.name, name)
  assert.equal(installed.version, version)

  await copyFile(new URL('./dsh-bundle-probe.mjs', import.meta.url), join(temp, 'probe.mjs'))
  const patch = join(temp, 'probe.yml')
  await writeFile(patch, '- insert:\n    - id: dsh-bundle-probe\n      name: ./probe.mjs\n')
  server = spawn(executable, ['web', '--patch', patch, '--no-open', '--port', '0'], {
    env, cwd: temp, stdio: ['ignore', 'pipe', 'pipe'],
  })
  exited = new Promise(resolve => { server.once('close', resolve) })
  let launchError
  server.once('error', error => { launchError = error })
  for (const stream of [server.stdout, server.stderr]) stream.on('data', data => { output += data })

  let launch
  const deadline = Date.now() + 60000
  while (Date.now() < deadline) {
    if (launchError) throw launchError
    if (server.exitCode !== null || server.signalCode !== null) throw new Error('DSH exited during startup')
    launch = output.match(/https?:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/)?.[0]
    if (launch) break
    await delay(100)
  }
  assert.ok(launch, 'DSH did not start the installed profile')
  const entry = await fetch(launch, { redirect: 'manual', signal: AbortSignal.timeout(10000) })
  const cookie = entry.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  assert.ok(cookie, 'DSH did not issue a login cookie')
  const probe = await fetch(new URL(probePath, launch), { headers: { cookie }, signal: AbortSignal.timeout(10000) })
  const body = await probe.text()
  assert.equal(probe.status, 200, `DSH runtime probe failed (HTTP ${probe.status}): ${body.slice(0, 250)}`)
  assert.ok(body === 'ok', 'DSH did not load the runtime probe')
  console.log(`DSH ${hostVersion}: ${name}@${version} installed, booted, and passed its runtime checks.`)
} catch (error) {
  const diagnostics = output.split('\n').filter(line => /warning|error|did not activate/i.test(line) && !/token|https?:\/\//i.test(line)).slice(-20)
  if (diagnostics.length) console.error(diagnostics.join('\n'))
  throw error
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill()
    const timer = setTimeout(() => server.kill('SIGKILL'), 5000)
    try { await exited } finally { clearTimeout(timer) }
  }
  await rm(temp, { recursive: true, force: true, maxRetries: 3 })
}
