# DeepSeek Harness plugins

All eight plugins require DeepSeek Harness `>=0.4.0-alpha.1` and install independently.
For DSH Web, run `dsh plugin --profile web add <package>` and restart the Web host.
For DSH Desktop, open the app once to initialize its profile, quit it fully, then run
`dsh plugin --profile desktop add <package>` with the Desktop-bundled command and reopen the app.
[Desktop plugin commands](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/desktop/README.md#bundled-command-runtime)

| Plugin | npm package |
| --- | --- |
| [Atlassian](packages/integrations/dsh-atlassian) | `@lornatang/dsh-atlassian` |
| [GitHub](packages/integrations/dsh-github) | `@lornatang/dsh-github` |
| [Frontgate (Web)](packages/access/dsh-frontgate) | `@lornatang/dsh-frontgate` |
| [Codex Security](packages/security/dsh-codex-security) | `@lornatang/dsh-codex-security` |
| [Security Audit](packages/security/dsh-security-audit) | `@lornatang/dsh-security-audit` |
| [Caveman](packages/workflow/dsh-caveman) | `@lornatang/dsh-caveman` |
| [Composer Predictions](packages/workflow/dsh-composer-predictions) | `@lornatang/dsh-composer-predictions` |
| [Superpowers](packages/workflow/dsh-superpowers) | `@lornatang/dsh-superpowers` |

## Develop a plugin

Each directory under `packages/<group>/<plugin>/` contains the plugin's
`package.json`, Cordis patches, and its own npm lockfile. Run the package
commands from its directory with Node.js 22.19 or newer.

```sh
cd packages/integrations/dsh-github
npm ci
npm run typecheck
npm test
npm pack
```

Install the resulting tarball into a test profile with
`dsh plugin --profile web add ./<filename>.tgz`. For a Caveman source build
without a matching GitHub Release, set `DSH_CAVEMAN_LEARN_BINARY` to a locally
built analyzer before testing session analysis.

## Test against DSH

Run `npm run test:dsh` from a package directory after building. Set `DSH_TEST_INSTALL_DIR` to the directory containing `node_modules/@deepseek-ai/dsh` and put pnpm on `PATH`. Optionally set `DSH_TEST_VERSION` to require an exact host version. The test installs a locally packed bundle in a temporary profile. Set `CHROME_PATH` for the browser checks in Atlassian, GitHub, and Composer Predictions.

CI checks that all plugins declare the same `engines.dsh` range and resolves the latest matching npm version once. Linux and macOS ARM64 each install that host once and run the selected bundles in separate profiles. Checks sharing an OS and Node version run in one job. A failed package marks the job as failed and the runner continues with the next package. A new matching DSH version triggers all eight plugins on a `main` push or scheduled check. Otherwise, pushes and pull requests test the affected packages. Manual runs test all eight. Selected packages also have Windows or macOS Intel package checks.

The npm lockfiles pin the development packages to DSH 0.4.0-alpha.1. The DSH CLI requires Node.js `^24.22.3 || >=26.13.1`. The package build and unit-test minimum is Node.js 22.19. Build from a repository checkout. The four Web clients share [one module wrapper](scripts/bundle-client.mjs). The wrapper and the test helpers in `.github/` stay out of the published bundles.
