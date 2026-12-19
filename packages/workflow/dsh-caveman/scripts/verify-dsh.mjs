import assert from 'node:assert/strict'
import { createDshTest, packBundle, stopServer } from '../../../../.github/dsh-test.mjs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const temp = await mkdtemp(join(tmpdir(), 'dsh-caveman-install-'))
const env = { ...process.env, DSH_HOME: join(temp, 'dsh-home'), CAVEMAN_HOME: join(temp, 'caveman-home') }
await mkdir(env.CAVEMAN_HOME)
await writeFile(join(env.CAVEMAN_HOME, 'cloud.json'), JSON.stringify({ modules: { browse: false, scripts: false }, execute: { mcp: false } }))
const dsh = createDshTest(temp, env)
let server
let output = ''
try {
  const version = await dsh.version()
  await dsh.run(['--profile', 'caveman-test', '--from-default-profile', 'web', '--dump-config'], 60000)
  await dsh.add('caveman-test', await packBundle(root, temp))
  const profile = join(env.DSH_HOME, 'profiles', 'caveman-test')
  const installed = JSON.parse(await readFile(join(profile, 'node_modules', '@lornatang', 'dsh-caveman', 'package.json'), 'utf8'))
  assert.equal(installed.name, '@lornatang/dsh-caveman')
  for (const role of ['investigator', 'builder', 'reviewer']) {
    const path = join(profile, 'node_modules', '@lornatang', 'dsh-caveman', 'vendor', 'caveman', 'agents', `cavecrew-${role}.md`)
    assert.ok((await readFile(path, 'utf8')).includes(`name: cavecrew-${role}`), `missing ${role} persona`)
  }
  const composed = (await dsh.run(['--profile', 'caveman-test', '--dump-config'])).stdout
  assert.ok(composed.includes('@lornatang/dsh-caveman'), 'bundle was not composed into the profile')
  for (const role of ['investigator', 'builder', 'reviewer']) {
    assert.ok(composed.includes(`preset-cavecrew-${role}`), `missing ${role} preset`)
    assert.ok(composed.includes(`tool-cavecrew-${role}`), `missing ${role} delegation tool`)
  }
  server = dsh.start(['--profile', 'caveman-test'])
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
  assert.ok(!/dsh: warning: \d+ entr(?:y|ies) did not activate/i.test(output), 'a DSH plugin did not activate')
  await stopServer(server)
  await dsh.run(['plugin', '--profile', 'caveman-test', 'remove', '@lornatang/dsh-caveman'])
  const removed = (await dsh.run(['--profile', 'caveman-test', '--dump-config'])).stdout
  assert.ok(!removed.includes('@lornatang/dsh-caveman'), 'bundle was not removed from the profile')
  assert.ok(!removed.includes('preset-cavecrew-investigator'), 'Cavecrew presets were not removed from the profile')
  console.log(`DSH ${version}: packed bundle installed, composed, booted, and removed in an isolated profile.`)
} catch (error) {
  const diagnostics = output.split('\n').filter(line => /caveman|warning|error/i.test(line) && !/token|https?:\/\//i.test(line)).slice(-20)
  if (diagnostics.length) process.stderr.write(diagnostics.join('\n') + '\n')
  throw error
} finally {
  await stopServer(server)
  if (dirname(resolve(temp)) !== resolve(tmpdir()) || !temp.includes('dsh-caveman-install-')) throw new Error('unexpected test directory')
  await rm(temp, { recursive: true, force: true, maxRetries: 3 })
}
