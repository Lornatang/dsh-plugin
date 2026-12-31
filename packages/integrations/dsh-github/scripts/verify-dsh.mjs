import assert from 'node:assert/strict'
import { createDshTest, packBundle, stopServer } from '../../../../.github/dsh-test.mjs'
import { randomBytes } from 'node:crypto'
import { copyFile, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { startMockMcp } from '../tests/mock-mcp.mjs'
import { verifyBrowser } from './browser-smoke.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const temp = await mkdtemp(join(tmpdir(), 'github-dsh-integration-'))
const home = join(temp, 'home')
const dshHome = join(temp, 'dsh-home')
const env = { ...process.env, HOME: home, DSH_HOME: dshHome, DSH_GITHUB_ENCRYPTION_KEY: randomBytes(32).toString('base64') }
const dsh = createDshTest(temp, env)
const mock = await startMockMcp()
let server
let output = ''
try {
  await mkdir(home, { recursive: true })
  const version = await dsh.version()
  await dsh.run(['--profile', 'github-test', '--from-default-profile', 'web', '--dump-config'], 60000)
  const profile = join(dshHome, 'profiles', 'github-test')
  await dsh.add('github-test', await packBundle(root, temp))
  const installed = JSON.parse(await readFile(join(profile, 'node_modules', '@lornatang', 'dsh-github', 'package.json'), 'utf8'))
  const expected = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  assert.equal(installed.version, expected.version)
  await writeFile(join(profile, 'cordis.patch.yml'), `- id: github\n  config:\n    url: '${mock.url}'\n`)
  async function checkProfile(codex) {
    output = ''
    server = dsh.start(['--profile', 'github-test'])
    server.stdout.on('data', (chunk) => { output += chunk })
    server.stderr.on('data', (chunk) => { output += chunk })
    let launch
    for (let i = 0; i < 900; i++) {
      launch = output.match(/https?:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/)?.[0]
      if (launch) break
      if (server.exitCode !== null) throw new Error('DSH exited during startup')
      await delay(100)
    }
    assert.ok(launch, 'DSH did not print an authenticated launch URL')
    const origin = new URL(launch).origin
    assert.equal((await fetch(origin + '/plugins/github/status')).status, 401)
    assert.ok([401, 403].includes((await fetch(origin + '/plugins/github/disconnect', { method: 'POST' })).status))
    const entry = await fetch(launch, { redirect: 'manual' })
    const cookie = entry.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ')
    assert.ok(cookie, 'DSH did not issue a login cookie')
    assert.ok([401, 403].includes((await fetch(origin + '/plugins/github/disconnect', { method: 'POST', headers: { cookie, origin: 'https://example.invalid' } })).status))
    let status
    for (let i = 0; i < 300; i++) {
      const response = await fetch(origin + '/plugins/github/status', { headers: { cookie }, signal: AbortSignal.timeout(10000) })
      if (response.status === 200) { status = await response.json(); break }
      await delay(100)
    }
    assert.equal(status?.status, 'idle', `plugin did not start: ${status?.error || 'no status'}`)
    assert.equal(status?.oauthAvailable, true, 'The bundled GitHub OAuth app must enable browser sign-in by default')
    const connected = await fetch(origin + '/plugins/github/connect', { method: 'POST', headers: { cookie, origin, 'content-type': 'application/json' }, body: JSON.stringify({ source: 'token', token: 'testtoken' }) })
    assert.equal(connected.status, 200)
    status = await connected.json()
    assert.equal(status.status, 'ready', `MCP bridge did not become ready: ${status.error || 'no status'}`)
    assert.equal(status.toolCount, codex ? 89 : 3)
    assert.equal(status.toolMode, codex ? 'codex' : 'mcp')
    if (codex) assert.equal(status.login, 'octocat')
    assert.ok(mock.requests.length > 0)
    assert.ok(mock.requests.every(({ toolsets }) => toolsets === 'context,repos,issues,pull_requests,users,actions'), 'MCP requests must use the default toolsets')
    const file = (await readdir(join(profile, 'data'))).find((name) => name.startsWith('dsh-github-github-'))
    assert.ok(file, 'encrypted credentials must be in the active profile')
    assert.doesNotMatch(await readFile(join(profile, 'data', file), 'utf8'), /testtoken/)
    if (codex) await verifyBrowser(launch, temp)
    const disconnected = await fetch(origin + '/plugins/github/disconnect', { method: 'POST', headers: { cookie, origin } })
    assert.equal(disconnected.status, 200)
    assert.equal((await disconnected.json()).toolCount, 0)
    console.log(`DSH ${version}: ${status.toolMode} profile, ${status.toolCount} tools, request fence and encrypted credentials passed.`)
  }
  await checkProfile(false)
  await stopServer(server)
  await copyFile(join(root, 'tests', 'github-api-fixture.mjs'), join(profile, 'github-api-fixture.mjs'))
  await writeFile(join(profile, 'cordis.patch.yml'), `- insert:
    - id: github-api-fixture
      name: ./github-api-fixture.mjs
- id: ui-settings-models
  config:
    credentialOnboarding: false
- id: workspace-controller
  config:
    documentsDirectory: ${JSON.stringify(join(temp, 'Documents'))}
`)
  await checkProfile(true)
} catch (error) {
  const diagnostics = output.split('\n').filter((line) => /github|warning|error/i.test(line) && !/token|https?:\/\//i.test(line)).slice(-20)
  if (diagnostics.length) process.stderr.write(diagnostics.join('\n') + '\n')
  throw error
} finally {
  await stopServer(server)
  await mock.close()
  await rm(temp, { recursive: true, force: true, maxRetries: 3 })
}
