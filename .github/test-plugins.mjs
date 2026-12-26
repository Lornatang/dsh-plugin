import { execSync } from 'node:child_process'
import { basename } from 'node:path'

// One host installation per runner. Each plugin still has its own lockfile and temporary DSH profile.
for (const cwd of JSON.parse(process.env.PACKAGES)) {
  const name = basename(cwd)
  const run = (command, env) => execSync(command, { cwd, stdio: 'inherit', env: { ...process.env, ...env } })
  console.log('::group::' + name)
  try {
    run('npm ci --no-audit --no-fund' + (name === 'dsh-security-audit' ? ' --ignore-scripts' : ''))
    run('npm test')
    run('git diff --exit-code -- lib')
    if (name === 'dsh-frontgate') run('npm run pack:verify')
    if (process.env.DSH_TEST_VERSION) {
      if (name === 'dsh-atlassian') {
        run('npm run test:dsh')
        run('npm run test:dsh', { DSH_TEST_MODE: 'server', DSH_TEST_UPGRADE_FROM: 'legacy-fixture', DSH_TEST_LANGUAGE: 'en-US' })
        run('npm run test:dsh', { DSH_TEST_MODE: 'server', DSH_TEST_LANGUAGE: 'zh-CN' })
      } else run('npm run test:dsh', { DSH_TEST_LANGUAGE: 'zh-CN' })
      if (process.platform === 'linux') run('npm audit --package-lock-only --audit-level=high')
    }
  } catch (error) {
    console.error('::error::' + name + ' failed: ' + error.message)
    process.exitCode = 1
  } finally {
    console.log('::endgroup::')
  }
}
