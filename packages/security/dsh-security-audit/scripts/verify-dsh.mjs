import assert from 'node:assert/strict'
import { createDshTest, packBundle, stopServer } from '../../../../.github/dsh-test.mjs'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { findDesktopHost } from './find-dsh.mjs'

const run = promisify(execFile)
const root = fileURLToPath(new URL('..', import.meta.url))
const temp = await mkdtemp(join(tmpdir(), 'dsh-security-audit-install-'))
const env = { ...process.env, DSH_HOME: join(temp, 'dsh-home') }
const dsh = createDshTest(temp, env, findDesktopHost())
let server
let output = ''
try {
  const version = await dsh.version()
  await dsh.run(['--profile', 'security-audit-test', '--from-default-profile', 'web', '--dump-config'], 60000)
  await dsh.add('security-audit-test', await packBundle(root, temp))
  const profile = join(env.DSH_HOME, 'profiles', 'security-audit-test')
  const installedRoot = join(profile, 'node_modules', '@lornatang', 'dsh-security-audit')
  const installed = JSON.parse(await readFile(join(installedRoot, 'package.json'), 'utf8'))
  assert.equal(installed.name, '@lornatang/dsh-security-audit')
  const original = await readFile(join(root, 'skills', 'security-audit', 'SKILL.md'))
  assert.deepEqual(await readFile(join(installedRoot, 'skills', 'security-audit', 'SKILL.md')), original)
  const input = join(temp, 'input.json')
  await writeFile(input, '[]')
  for (const script of ['validate-findings.cjs', 'validate-coverage-ledger.cjs']) {
    const result = await run(process.execPath, [join(installedRoot, 'skills', 'security-audit', script), input], { env, cwd: temp, timeout: 30000 })
    assert.match(result.stdout, /PASS:/u, `${script} did not validate an installed input`)
  }
  const composed = (await dsh.run(['--profile', 'security-audit-test', '--dump-config'])).stdout
  assert.ok(composed.includes('@lornatang/dsh-security-audit'), 'bundle was not composed into the profile')
  server = dsh.start(['--profile', 'security-audit-test'])
  server.stdout.on('data', chunk => { output += chunk })
  server.stderr.on('data', chunk => { output += chunk })
  let launch
  for (let attempt = 0; attempt < 600; attempt++) {
    launch = output.match(/https?:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/)?.[0]
    if (launch) break
    if (server.exitCode !== null) throw new Error('DSH exited while loading the package')
    await delay(100)
  }
  assert.ok(launch, 'DSH did not start the installed profile')
  const response = await fetch(new URL(launch).origin, { redirect: 'manual', signal: AbortSignal.timeout(10000) })
  assert.ok(response.status < 500, `DSH returned HTTP ${response.status}`)
  console.log(`DSH ${version}: packed bundle installed, composed, and booted in an isolated profile.`)
} catch (error) {
  const diagnostics = output.split('\n').filter(line => /security-audit|warning|error/i.test(line) && !/token|https?:\/\//i.test(line)).slice(-20)
  if (diagnostics.length) process.stderr.write(diagnostics.join('\n') + '\n')
  throw error
} finally {
  await stopServer(server)
  if (dirname(resolve(temp)) === resolve(tmpdir()) && temp.includes('dsh-security-audit-install-')) {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 })
  } else {
    process.stderr.write(`warning: refusing to remove unexpected test directory ${temp}\n`)
  }
}
