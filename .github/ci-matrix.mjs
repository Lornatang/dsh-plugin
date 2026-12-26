import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'

const { GITHUB_EVENT_NAME: event, GITHUB_REF, GITHUB_EVENT_PATH, GITHUB_OUTPUT } = process.env
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trimEnd()
const git = (...args) => run('git', ...args)
const packages = git('ls-files', '-z', '--', 'packages/*/*/package.json').split('\0')
  .filter(file => /^packages\/[^/]+\/[^/]+\/package\.json$/u.test(file)).map(dirname)

function affected() {
  if (event === 'workflow_dispatch' || event === 'schedule') return []
  const payload = JSON.parse(readFileSync(GITHUB_EVENT_PATH, 'utf8'))
  const base = payload.pull_request?.base.sha ?? payload.before
  if (!/^(?!0+$)[a-f0-9]{40}$/u.test(base ?? '')) return packages
  try { git('rev-parse', '--verify', '--quiet', base + '^{commit}') } catch {
    try { git('fetch', '--no-tags', '--depth=1', 'origin', base) } catch { return packages }
  }
  const files = git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD').split('\0')
    .filter(file => file && file !== 'README.md')
  if (files.some(file => !packages.some(pkg => file.startsWith(pkg + '/')))) return packages
  return packages.filter(pkg => files.some(file => file.startsWith(pkg + '/')))
}

// The result step records the common version only after both host platforms pass.
function previousVersion() {
  const api = (path, query) => run('gh', 'api', 'repos/{owner}/{repo}/actions/' + path, '--jq', query)
  try {
    const id = api('workflows/ci.yml/runs?branch=main&status=success&exclude_pull_requests=true&per_page=1', '.workflow_runs[0].id // empty')
    return id && api('runs/' + id + '/jobs?per_page=100',
      '.jobs[] | select(.name == "CI result").steps[] | select(.conclusion == "success").name | select(startswith("Verified DSH on Linux and macOS ")) | split(" ")[-1]')
  } catch {
    console.warn('::warning::No previous DSH version available. Testing all plugins.')
    return ''
  }
}

const changed = affected()
const checkVersion = GITHUB_REF === 'refs/heads/main' && (event === 'push' || event === 'schedule')
const manual = event === 'workflow_dispatch'
let version = ''
if (checkVersion || manual || changed.length) {
  const ranges = new Set(packages.map(pkg => JSON.parse(readFileSync(pkg + '/package.json', 'utf8')).engines?.dsh))
  const [range] = ranges
  if (ranges.size !== 1 || !range) throw new Error('All plugins must declare the same engines.dsh range')
  const versions = JSON.parse(run('npm', 'view', '@deepseek-ai/dsh@' + range, 'version', '--json'))
  version = Array.isArray(versions) ? versions.at(-1) : versions
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/u.test(version)) throw new Error('Invalid DSH version')
}
const all = manual || (checkVersion && changed.length !== packages.length && previousVersion() !== version)
const hosts = all ? packages : changed
const select = (...names) => changed.filter(pkg => names.includes(basename(pkg)))
const windows = select('dsh-frontgate', 'dsh-security-audit')
const include = []
function job(os, node, list, integration = false) {
  if (list.length) include.push({ os, node, packages: list, integration, native: integration && os === 'ubuntu-24.04' && select('dsh-caveman').length > 0 })
}
job('ubuntu-24.04', '24', hosts, true)
job('macos-15', '24', hosts, true)
job('ubuntu-24.04', '22.19.0', changed)
job('windows-latest', '22.19.0', windows)
job('windows-latest', '24', windows)
job('windows-2025', '24', select('dsh-atlassian', 'dsh-codex-security'))
job('macos-15-intel', '24', select('dsh-codex-security'))
appendFileSync(GITHUB_OUTPUT, `matrix=${JSON.stringify({ include })}\nversion=${version}\n`)
