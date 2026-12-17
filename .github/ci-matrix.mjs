import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'

const linux = 'ubuntu-24.04'
const minimum = '22.19.0'
const git = args => execFileSync('git', args, { encoding: 'utf8' })
const packages = git(['ls-files', '-z', '--', 'packages/*/*/package.json']).split('\0')
  .filter(file => /^packages\/[^/]+\/[^/]+\/package\.json$/u.test(file)).map(dirname)
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
const fullAudit = ['schedule', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME)
const base = event.pull_request?.base.sha ?? event.before

function affected() {
  if (fullAudit || !/^(?!0+$)[a-f0-9]{40}$/u.test(base ?? '')) return packages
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
const include = affected().flatMap(pkg => {
  const name = basename(pkg)
  const integration = name === 'dsh-caveman' ? name :
    pkg.startsWith('packages/integrations/') || ['dsh-frontgate', 'dsh-security-audit'].includes(name) ? 'dsh' : ''
  const primary = { package: pkg, node: '24', os: linux }
  if (fullAudit) return [integration === 'dsh' ? { ...primary, integration } : { ...primary, auditOnly: true }]
  const extra = [[minimum, linux], ...(additional[name] ?? [])]
  return [{ ...primary, integration }, ...extra.map(([node, os]) => ({ package: pkg, node, os }))]
})
appendFileSync(process.env.GITHUB_OUTPUT, `matrix=${JSON.stringify({ include })}\n`)
