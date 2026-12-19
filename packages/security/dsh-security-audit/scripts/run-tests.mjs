import { spawnSync } from 'node:child_process'
import { constants, existsSync } from 'node:fs'
import { delimiter, dirname } from 'node:path'

// Git for Windows usually adds only its cmd directory to PATH.
if (process.platform === 'win32') {
  const shell = spawnSync('git', ['var', 'GIT_SHELL_PATH'], { encoding: 'utf8' }).stdout?.trim()
  if (shell && existsSync(shell)) process.env.PATH += delimiter + dirname(shell)
}

const safeOpen = Number.isInteger(constants.O_NOFOLLOW) && constants.O_NOFOLLOW !== 0 &&
  Number.isInteger(constants.O_NONBLOCK) && constants.O_NONBLOCK !== 0
const args = ['--test']
if (!safeOpen && process.platform !== 'win32') {
  console.log('Safe no-follow input opening is unavailable; skipping CLI tests and checking fail-closed behavior instead.')
  args.push('--test-skip-pattern=CLI')
}
args.push('tests/*.test.mjs', 'skills/security-audit/*.test.cjs')
if (process.platform !== 'win32') {
  // Upstream runs these suites on POSIX hosts only: they build git repositories
  // with POSIX paths and start fake harnesses that are POSIX shell scripts.
  args.push(
    'skills/security-audit/diff-review/*.test.cjs',
    'skills/security-audit/unit-review/*.test.cjs',
    'skills/security-audit/deps/*.test.cjs',
    'skills/security-audit/delegate/*.test.cjs',
  )
}
const result = spawnSync(process.execPath, args, { stdio: 'inherit' })
if (result.error) throw result.error
let status = result.status ?? 1
if (status === 0 && process.platform !== 'win32') {
  const python = spawnSync('python3', ['--version'], { encoding: 'utf8' })
  if (python.error || python.status !== 0) {
    console.log('python3 is unavailable; skipping the OMP source tool boundary test.')
  } else {
    const boundaries = spawnSync('python3', ['-B', 'skills/security-audit/delegate/omp-source.test.py'], { stdio: 'inherit' })
    if (boundaries.error) throw boundaries.error
    status = boundaries.status ?? 1
  }
}
process.exit(status)
