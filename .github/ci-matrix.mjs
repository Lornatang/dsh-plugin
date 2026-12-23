import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'

const linux = 'ubuntu-24.04'
const minimum = '22.19.0'
const git = args => execFileSync('git', args, { encoding: 'utf8' })
const packages = git(['ls-files', '-z', '--', 'packages/*/*/package.json']).split('\0')
  .filter(file => /^packages\/[^/]+\/[^/]+\/package\.json$/u.test(file)).map(dirname)
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
const primaryOnly = ['schedule', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME)
const mainPush = process.env.GITHUB_EVENT_NAME === 'push' && process.env.GITHUB_REF === 'refs/heads/main'
const base = event.pull_request?.base.sha ?? event.before

function affected() {
  if (primaryOnly || !/^(?!0+$)[a-f0-9]{40}$/u.test(base ?? '')) return packages
  try { git(['rev-parse', '--verify', '--quiet', `${base}^{commit}`]) } catch {
    try { git(['fetch', '--no-tags', '--depth=1', 'origin', base]) } catch { return packages }
  }
  const files = git(['diff', '--name-only', '--no-renames', '-z', base, 'HEAD']).split('\0')
    .filter(file => file && file !== 'README.md')
  if (files.some(file => !packages.some(pkg => file.startsWith(`${pkg}/`)))) return packages
  return packages.filter(pkg => files.some(file => file.startsWith(`${pkg}/`)))
}

const windows = [[minimum, 'windows-latest'], ['24', 'windows-latest']]
const additional = {
  'dsh-frontgate': windows,
  'dsh-atlassian': [['24', 'windows-2025']],
  'dsh-codex-security': ['windows-2025', 'macos-26', 'macos-15-intel'].map(os => ['24', os]),
  'dsh-security-audit': windows,
}
const affectedPackages = new Set(affected())
const include = packages.flatMap(pkg => {
  const name = basename(pkg)
  const primary = { package: pkg, node: '24', os: linux, integration: 'dsh' }
  if (primaryOnly) return [primary]
  if (!affectedPackages.has(pkg)) return mainPush ? [primary] : []
  const extra = [[minimum, linux], ...(additional[name] ?? [])]
  return [{ ...primary, cavemanNative: name === 'dsh-caveman' }, ...extra.map(([node, os]) => ({ package: pkg, node, os }))]
})
appendFileSync(process.env.GITHUB_OUTPUT, `matrix=${JSON.stringify({ include })}\n`)
