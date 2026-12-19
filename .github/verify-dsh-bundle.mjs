import assert from 'node:assert/strict'
import { createDshTest, packBundle, stopServer } from './dsh-test.mjs'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { probePath } from './dsh-bundle-probe.mjs'

const { name, version } = JSON.parse(await readFile('package.json', 'utf8'))
const temp = await mkdtemp(join(tmpdir(), 'dsh-bundle-test-'))
const env = { ...process.env, HOME: join(temp, 'home'), DSH_HOME: join(temp, 'dsh-home'), DSH_BUNDLE_UNDER_TEST: name }
const dsh = createDshTest(temp, env)
let server
let output = ''

try {
  await mkdir(env.HOME)
  const hostVersion = await dsh.version()
  await dsh.add('web', await packBundle(process.cwd(), temp))
  const installed = JSON.parse(await readFile(join(env.DSH_HOME, 'profiles', 'web', 'node_modules', name, 'package.json'), 'utf8'))
  assert.equal(installed.name, name)
  assert.equal(installed.version, version)

  await copyFile(new URL('./dsh-bundle-probe.mjs', import.meta.url), join(temp, 'probe.mjs'))
  const patch = join(temp, 'probe.yml')
  await writeFile(patch, '- insert:\n    - id: dsh-bundle-probe\n      name: ./probe.mjs\n')
  server = dsh.start(['web', '--patch', patch])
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
  await stopServer(server)
  await rm(temp, { recursive: true, force: true, maxRetries: 3 })
}
