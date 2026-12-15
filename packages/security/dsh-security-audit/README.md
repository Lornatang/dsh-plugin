---
description: "A security-audit skill inside a dsh profile: guided reviews, unit and diff reviews, six-phase coverage-led audits, structured findings, and report validators."
kind: "package-bundle"
---

# @lornatang/dsh-security-audit

English | [中文](README.zh.md)

## Summary

`dsh-security-audit` registers a security-audit skill in a dsh profile. The skill guides focused security questions, reviews a single change, drafts a threat model, and—when explicitly requested—runs a default scripted unit review or a deeper six-phase codebase audit with a coverage ledger, independently checked findings, and reports. Add it with the `add` command and restart the profile; invoke `/security-audit` or ask for a security review. The boundary: the package supplies instructions, scripts, and validators, while the host supplies the agent, delegation, tools, and any sandbox needed to execute target-controlled code.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The layer contributes one skill and its files. The active agent decides how to follow those instructions, the profile controls tool permissions and available subagents, and the host provides the execution environment. Install it into the profile whose sessions should use the skill.

### Install into a profile

```text
dsh plugin --profile <name> add @lornatang/dsh-security-audit
dsh plugin --profile <name> remove @lornatang/dsh-security-audit
```

Prebuilt tarballs are available in [GitHub Releases](https://github.com/Lornatang/dsh-plugin/releases) under tags such as `dsh-security-audit-v<version>`.

The `add` command composes the bundle into the profile. `package.json` declares `cordis.patch.yml` through `dsh.bundle.patch`; the patch inserts the `security-audit` row and loads the host entry. Restart DSH after `add` or `remove` so the profile is composed again. Node.js 22.19 or newer and a profile with a compatible `skills` service are required. The upstream scripts also need `git` for repository workflows; Python 3 is optional and only used by the OMP source-reader boundary tool and its test.

In a session opened on the target codebase, ask a focused security question, request a full audit, request a review of one change, or invoke `/security-audit`. The skill uses guidance mode for focused questions and investigations. It starts a full audit only for an explicit audit, penetration test, comprehensive review, or request for report artifacts; loading the skill alone does not start an audit or create files.

### What you get

| Surface | Provided by |
|---|---|
| `security-audit` skill for model and user invocation | host entry and provider, `src/index.ts` and `src/skills.ts` |
| Audit instructions and domain-specific hunting guides | `skills/security-audit/*.md` |
| Scripted unit-review workflow and helpers | `skills/security-audit/UNIT-REVIEW.md`, `unit-review/*.cjs` and `unit-review/*.md` |
| Diff-review workflow and helpers | `skills/security-audit/DIFF-REVIEW.md`, `diff-review/*.cjs` and `diff-review/*.md` |
| Threat model, delegation, framework, and organization context guidance | `THREAT-MODEL.md`, `DELEGATION.md`, `FRAMEWORK-DEFAULTS.md`, `ORG-CONTEXT-TEMPLATE.md`, `prompt-parts.md`, and their helpers |
| Structured findings schema | `skills/security-audit/report-schema.json` |
| Findings and coverage-ledger validators | `skills/security-audit/validate-findings.cjs` and `validate-coverage-ledger.cjs` |
| DSH bounded readers and shared validation helpers | `bounded-input.cjs`, `windows-safe-input.cjs`, and `validation-helpers.cjs` |

The skill has three main workflows:

- **Unit review (default).** `advise.cjs` reads the repository and recommends steps; `unit-review/plan-units.cjs` divides files into units, one read-only reviewer per unit, and `merge-units.cjs` writes `FINAL-REPORT.md`, `final.json`, `findings.json`, SARIF, and `baseline.json`. Later passes—second checks, cross-unit resolution, lifecycle, dependency checks, entry points, variants, history, and chains—follow the same scripted pipeline. Unit review does not execute target code and is the default full-audit workflow.
- **Diff review.** For one change (branch, pull request, merge request, or working tree), `diff-review/build-packet.cjs` prepares one bounded prompt and `diff-review/gate.cjs` validates the result and emits comments and SARIF/Code Quality reports. Use it in CI or a session; it does not run the six phases.
- **Six-phase audit.** Requested by name or when the user needs sandboxed reproduction, a coverage ledger, independent verification, or the six-phase artifact set: `REPORT.md`, `FINDINGS-DETAIL.md`, `NEEDS-VALIDATION.md`, `findings.json`, and `coverage-ledger.json`. It distinguishes `confirmed`, `needs_validation`, and `rejected` findings; a confirmed finding needs a concrete trust-boundary violation and demonstrated result. A blocked source-grounded lead remains `needs_validation` with the missing fact and a validation plan. For a six-phase audit, the default output directory is `~/security-audit-skill/<repo-name>/run-<N>`, outside the target repository; the parent owns the shared files and each delegated worker receives separate scratch and artifact directories. An output directory inside the target is allowed only when the user explicitly chooses it and the parent verifies that version control ignores it.

A threat-model request produces one draft file (`THREAT-MODEL.md`) without running an audit. In a six-phase audit, the `quick`, `standard`, and `deep` profiles change the breadth and redundancy of the work; `standard` is the default. A scoped or `quick` run reports partial coverage and the agent must state coverage gaps and budget limits.

The validators can also be run directly from the installed skill directory:

```text
node <skill-dir>/validate-findings.cjs [--repo <checkout>] [--unsafe-open] <output-dir>/findings.json
node <skill-dir>/validate-coverage-ledger.cjs [options] <output-dir>/coverage-ledger.json
```

`validate-findings.cjs` checks the schema, finding invariants, and—with `--repo`—that trace and evidence locations name regular files inside the checkout and do not exceed each file's line count. `validate-coverage-ledger.cjs` checks unit state and canonical IDs, local-check artifact files, and optional cross-checks: `--repo` for starting/reviewed paths, `--findings` for fingerprint consistency, `--parent` to reject parent-owned live work, and `--skill` to check block names against the bundled markdown. Both validators accept UTF-8 JSON up to 5 MiB, reject duplicate object keys, bound nesting depth, arrays, object fields, and reported errors, and reject a UTF-8 byte-order mark. A passing validator checks structure and recorded invariants; it does not independently prove a finding.

### Input safety

Both validators use the DSH bounded input readers:

- On POSIX systems with `O_NOFOLLOW` and `O_NONBLOCK`, inputs are opened nonblocking without following a symlink, checked as regular files, and read within their byte limit.
- On Windows, `windows-safe-input.cjs` uses the packaged native `@koromix/koffi-win32-*` binding to pin directory and file handles, require a direct local drive, reject network paths, device names, substituted-drive paths, and reparse points, and enforce the same byte limit and UTF-8 decoding. If the native binding is missing or incompatible, the validators fail closed.
- `--unsafe-open` (or `SECURITY_AUDIT_UNSAFE_OPEN=1`) is an explicit opt-in to read a symlink's target and, on a non-Windows platform without safe open flags, to use a weaker `lstat`/`open`/`fstat` identity check after printing a warning. Without it the validators refuse symlinks and fail closed on unsupported platforms. The Windows native handle checks remain in force; the opt-in does not bypass missing native support.

Source-file reads used by `--repo` count raw bytes and accept CR, LF, and CRLF line endings without loading up to 64 MiB source files into a string.

### Credentials

The package has no account connection, credential store, API endpoint, or settings page. It does not register a network service or collect credentials. Any tools used by an agent during a review remain subject to the host profile's configuration and permissions. The dependency-check script contacts public registries only after the agent asks for user approval in the workflow.

### Configuration

The bundle ships this patch; no plugin-specific configuration fields are declared:

```yaml
# cordis.patch.yml
- insert:
    - id: security-audit
      name: '@lornatang/dsh-security-audit'
```

The row requires the host's `skills` service. Its provider contributes the `security-audit` name, description, invocation policy, and skill-directory resource base. If another provider supplies the same skill name, DSH's registry precedence determines which definition is selected.

### Troubleshooting

- **The skill is missing** — restart the profile after installation, verify that the profile includes the `skills` service, and check the DSH log for a failed provider or missing `SKILL.md`.
- **A different skill with the same name loads** — inspect the other providers and the registry's precedence rules for the active workspace and scope.
- **A Windows validator cannot open the input** — use a direct local volume path without substituted drives, network paths, device names, or reparse points in the path. Confirm that optional dependencies were installed for the host architecture. Native support is required even with `--unsafe-open`.
- **A POSIX platform has no safe open flags** — run in Docker or WSL2, or pass `--unsafe-open` only when you accept the weaker check and warning.
- **A validator rejects the document** — check its reported error, UTF-8 encoding, 5 MiB input limit, and the expected findings or coverage-ledger structure. A UTF-8 byte-order mark and duplicate object keys are rejected. For `--repo` failures, check that the checkout is complete (sparse checkouts and Git LFS pointers can omit named files).
- **A local reproduction cannot meet the sandbox controls** — do not execute target-controlled code; retain the affected lead as `needs_validation` and record the missing control and a safe validation plan.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

The workflow, scripts, and report schema derive from [Cloudflare security-audit-skill at `15939b9`](https://github.com/cloudflare/security-audit-skill/tree/15939b9ecd55c2dcf402c1fb053d370ac94da467), synced from baseline `c1c8a8c` across 68 upstream commits. DSH uses its own bounded, platform-specific input readers and plugin packaging; upstream `safe-open.cjs` and its tests remain in the skill directory, while the DSH validators use `bounded-input.cjs`/`windows-safe-input.cjs` so native Windows handle protection is preserved. Upstream now allows checks within one archived attempt to share an artifact while still rejecting reuse across attempts and reused verifier owners; older ledgers that violate the new archived-attempt rules can fail validation. Audit findings depend on the host, model, and review conditions.

<details>
<summary>Implementation internals — click to expand</summary>

The bundle declares one host entry in `package.json` and mounts it with `cordis.patch.yml`. The module registers as `security-audit` and injects `skills`. `apply` locates the packaged `skills/` directory relative to `lib/index.js` and registers a provider for the lifetime of the plugin.

`createSkillProvider` reads the skill frontmatter for the name and description and advertises one candidate with source `bundled`, provider `dsh-security-audit`, rank 600, and both model and user invocation enabled. Loading the candidate reads the body and exposes the skill directory as the base for relative files. A missing file makes discovery incomplete; if the file disappears after discovery, the provider invalidates the catalog and returns no definition. Disposing the plugin unregisters its provider.

The two CLI validators check JSON structure and security-audit-specific invariants. `bounded-input.cjs` provides POSIX `O_NOFOLLOW`/`O_NONBLOCK` bounded reads with symlink refusal, a warning weak-check fallback only under `--unsafe-open`, and bounded line counting for `--repo`. On Windows it delegates to `windows-safe-input.cjs`, which verifies a direct local volume, pins directory and file handles through Koffi, rejects reparse points and non-disk inputs, and enforces byte limits and UTF-8 decoding; it fails closed when the native binding or safe path checks are unavailable. `validation-helpers.cjs` shares Unicode checks, path validation, diagnostic escaping, and truncated error lists between the validators. `safe-open.cjs` is kept as part of the upstream skill resources and test suite.

| Source | Contents |
|---|---|
| `cordis.patch.yml` | The layer: one insert entry, row id `security-audit`. |
| `src/index.ts` | `apply`: locate the skill directory and register the provider. |
| `src/skills.ts` | Skill metadata parsing, discovery, loading, resource base, and invalidation. |
| `skills/security-audit/SKILL.md` | Operating modes, workflow selection, audit setup, safety rules, profiles, and workflow. |
| `skills/security-audit/UNIT-REVIEW.md`, `DIFF-REVIEW.md`, `THREAT-MODEL.md`, `DELEGATION.md` | Scripted unit-review and diff-review workflows, threat-model format, and harness delegation guidance. |
| `skills/security-audit/advise.cjs`, `unit-review/*`, `diff-review/*`, `deps/*`, `delegate/*` | Repository advice, packet builders, planners, merges, cross-unit and final reports, diff gate, dependency scanner, and agent runner. |
| `skills/security-audit/*-*.md` | Domain-specific hunting guides and prompt parts. |
| `skills/security-audit/report-schema.json` | Structured findings schema and verdict branches. |
| `skills/security-audit/validation-helpers.cjs` | Shared Unicode, path, diagnostic, and bounded-error helpers. |
| `skills/security-audit/bounded-input.cjs`, `windows-safe-input.cjs` | DSH bounded POSIX reader/line counter and native Windows handle reader/line counter. |
| `skills/security-audit/validate-*.cjs` | Findings and coverage validation, source-location and cross-checks, limits, and CLI entry points. |
| `skills/security-audit/safe-open.cjs`, `safe-git.cjs`, `target-files.cjs` | Upstream safe-open, safe-git, and target-file helpers used by the skill scripts. |
| `skills/security-audit/**/*.test.cjs` | Upstream script and validator tests, including nested review suites; excluded from the published tarball. |
| `tests/*.test.mjs` | Registry lifecycle, platform behavior, Windows validator regression, and benchmark tests. |
| `examples/sparse-checkout/create-fixture.sh` | Test fixture used by the upstream sparse-checkout tests; not published. |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [CHANGELOG.md](CHANGELOG.md) — package release history.
- [scripts/verify-dsh.mjs](scripts/verify-dsh.mjs) — installs the packed bundle into a temporary profile, runs its validators, and boots DSH.
- [Skill instructions](skills/security-audit/SKILL.md) — modes, execution boundary, profiles, evidence rules, and outputs.
- [Upstream Cloudflare security-audit-skill](https://github.com/cloudflare/security-audit-skill/tree/15939b9ecd55c2dcf402c1fb053d370ac94da467) — source documentation, the container kit, and CI examples. The upstream repo-level `containers/` kit is not bundled in this package; consult the upstream repository for its Docker guidance.
- [DeepSeek Harness configuration catalog](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/config-catalog.md) — the loader semantics the bundle row follows.
- [NOTICE](NOTICE) and [MIT license](LICENSE) — package notices and license.

-----

<a id="model-experience"></a>
## Model Experience

Through the host's skill catalog: when the `skill` tool is visible, the model can see the `security-audit` name and description and load its instructions. A user can invoke the same skill directly with `/security-audit`; the host supplies the instructions and their resource base to the session. The package adds no separate tool definitions. The skill's scripts are run by the agent with the host's shell tool, and agent delegation follows the host's subagent capabilities.

#### KV Cache effect

The skill catalog is part of session context. Adding or removing the provider, changing its summary, or loading the skill body changes the affected context. A model provider that supports prompt caching may reuse an unchanged prefix; reuse and invalidation depend on that provider and on the resulting session messages. This package does not configure or measure the cache.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

These limits describe what the skill needs from the profile and what its validators can establish.

- **The package supplies instructions and scripts, not an audit engine** — the agent, available tools, and host delegation determine how the workflow can be carried out.
- **Full audits need independent subagents** — the scripted unit review and six-phase workflow assign separate reviewers, checkers, and verifiers; a host without the required delegation cannot complete those steps as written. The bundled `delegate/run-agents.cjs` is an upstream fallback for harnesses where the current host cannot start subagents; its harnesses and sandbox constraints are documented in `DELEGATION.md`.
- **Target-controlled execution needs a sandbox** — the host must enforce the network, environment, filesystem, and resource controls in the skill. Missing controls block that execution and leave affected leads to be validated. The six-phase workflow's artifact promotion also requires trusted parent-side code with strong filesystem semantics.
- **Coverage is bounded** — a `quick` or scoped six-phase run is partial, and a budget may leave work deferred or a run incomplete. A report must state those gaps.
- **Windows input paths are restricted** — validators accept direct local volume paths and reject substituted drives, network paths, device names, and reparse points, including reparse-point path components. Native support is required.
- **The POSIX fallback is weaker** — using `--unsafe-open` on a platform without `O_NOFOLLOW`/`O_NONBLOCK` relies on an identity recheck and prints a warning; a symlink input is read through its target only when explicitly opted in.
- **Upstream repo-level extras are not bundled** — the upstream `containers/` kit, root `SECURITY.md`/`CONTRIBUTING.md`, and repository-level examples are outside this package; only the skill directory, its test fixture, and package-level files are included. Dependency checking needs network access and explicit user approval.
- **Validation is structural** — the schema, ledger, and cross-check validators cannot establish that a finding is true, that an audit covered every path, or that the host supplied an adequate sandbox.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

`npm run build` cleans `lib` and compiles the host entry and declarations with TypeScript. `lib` is committed and CI runs `git diff --exit-code -- lib`, so rebuild and commit it with source changes. `npm run typecheck` checks without emitting. `npm test` builds first, then runs the registry, validator, platform, and upstream skill tests; nested diff-review, unit-review, dependency, and delegation suites run on POSIX hosts (as in upstream CI), and the Python OMP source-boundary test runs when `python3` is available. `prepack` runs that suite. `npm run test:dsh` packs the bundle, installs it into an isolated profile, runs both installed validators, and boots DSH. On Windows it detects the desktop host from `dsh.cmd` on `PATH`. Set `DSH_TEST_EXECUTABLE` and, for the desktop host, `DSH_TEST_ENTRY` to select a different executable.

`node scripts/benchmark-validation.mjs` measures the findings CLI with 1,000 records and, on Windows, a bounded 4 MiB read. Pass another checkout's `skills/security-audit` directory to compare implementations on the same machine.

The [blinded review quality benchmark](benchmarks/review-quality/README.md) scores verdicts and source citations on toy state contracts. Run it from a source checkout.

Node.js 22.19 or newer is required. The package declares the `skills` service and Cordis as peers, uses `yaml` to read frontmatter, and ships platform-specific Windows native bindings as optional dependencies. The package declares no DSH version constraint. The skill scripts are dependency-free Node.js scripts and invoke `git` (and optionally `python3`) only as documented by the workflow.

</details>
