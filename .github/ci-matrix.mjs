import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'

const linux = 'ubuntu-24.04'
const minimum = '22.19.0'
const baselineStep = 'Verified DSH next on Linux and macOS '
const git = args => execFileSync('git', args, { encoding: 'utf8' })
const packages = git(['ls-files', '-z', '--', 'packages/*/*/package.json']).split('\0')
  .filter(file => /^packages\/[^/]+\/[^/]+\/package\.json$/u.test(file)).map(dirname)
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
const eventName = process.env.GITHUB_EVENT_NAME
const manual = eventName === 'workflow_dispatch'
const scheduled = eventName === 'schedule'
const main = process.env.GITHUB_REF === 'refs/heads/main'
const base = event.pull_request?.base.sha ?? event.before

function affected() {
  if (manual || scheduled) return []
  if (!/^(?!0+$)[a-f0-9]{40}$/u.test(base ?? '')) return packages
  try { git(['rev-parse', '--verify', '--quiet', `${base}^{commit}`]) } catch {
    try { git(['fetch', '--no-tags', '--depth=1', 'origin', base]) } catch { return packages }
  }
  const files = git(['diff', '--name-only', '--no-renames', '-z', base, 'HEAD']).split('\0')
    .filter(file => file && file !== 'README.md')
  if (files.some(file => !packages.some(pkg => file.startsWith(`${pkg}/`)))) return packages
  return packages.filter(pkg => files.some(file => file.startsWith(`${pkg}/`)))
}

async function actions(path) {
  const url = `${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/actions/${path}`
  const response = await fetch(url, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${process.env.GH_TOKEN}` },
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`GitHub Actions API returned HTTP ${response.status}`)
  return response.json()
}

async function previousVersion() {
  // A successful main run either tested every plugin or reused the same verified version.
  try {
    const { workflow_runs: runs } = await actions('workflows/ci.yml/runs?branch=main&status=success&exclude_pull_requests=true&per_page=2')
    const previous = runs.find(run => String(run.id) !== process.env.GITHUB_RUN_ID)
    if (!previous) return ''
    for (let page = 1; ; page++) {
      const { jobs } = await actions(`runs/${previous.id}/jobs?per_page=100&page=${page}`)
      const result = jobs.find(job => job.name === 'CI result')
      if (result) {
        const step = result.steps.find(step => step.conclusion === 'success' && step.name.startsWith(baselineStep))
        return step?.name.slice(baselineStep.length) ?? ''
      }
      if (jobs.length < 100) return ''
    }
  } catch {
    console.warn('::warning::Could not read the last successful DSH next version. Testing all plugins.')
    return ''
  }
}

const windows = [[minimum, 'windows-latest'], ['24', 'windows-latest']]
const additional = {
  'dsh-frontgate': windows,
  'dsh-atlassian': [['24', 'windows-2025']],
  'dsh-codex-security': ['windows-2025', 'macos-15-intel'].map(os => ['24', os]),
  'dsh-security-audit': windows,
}
const affectedPackages = new Set(affected())
const checkVersion = main && (eventName === 'push' || scheduled)
let version = ''
if (checkVersion || manual || affectedPackages.size > 0) {
  version = execFileSync('npm', ['view', '@deepseek-ai/dsh@next', 'version'], { encoding: 'utf8' }).trim()
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/u.test(version)) throw new Error('Could not resolve the DSH next version')
  console.log(`Resolved DSH next to ${version}`)
}
const previous = checkVersion ? await previousVersion() : ''
const runAll = manual || (checkVersion && version !== previous)
if (checkVersion) console.log(`Previously verified DSH next: ${previous || 'none'}. Testing ${runAll ? 'all' : 'affected'} plugins.`)
const include = packages.flatMap(pkg => {
  const name = basename(pkg)
  const primary = { package: pkg, node: '24', os: linux, integration: 'dsh' }
  if (!affectedPackages.has(pkg)) return runAll ? [primary] : []
  const extra = [[minimum, linux], ...(additional[name] ?? [])]
  return [{ ...primary, cavemanNative: name === 'dsh-caveman' }, ...extra.map(([node, os]) => ({ package: pkg, node, os }))]
})
const macosPackages = runAll ? packages : [...affectedPackages]
appendFileSync(process.env.GITHUB_OUTPUT, [
  `matrix=${JSON.stringify({ include })}`,
  `macos-packages=${JSON.stringify(macosPackages)}`,
  `version=${version}`,
  '',
].join('\n'))
