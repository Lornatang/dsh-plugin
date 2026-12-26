# Sealed Scan Contract

This contract defines the canonical machine-readable documents for a scan that reached a sealed terminal outcome, and the readable report projected from them.

## Canonical documents

Open the [current example manifest](../examples/completed-scan/scan-manifest.json) alongside its findings and readable report.

| File or field | What it contains |
| --- | --- |
| `scan-manifest.json` | Immutable receipt with scan ID, target, scope, terminal status, completion time and artifact digests. |
| `findings.json` | Semantic finding records retained at the terminal outcome. The manifest's `scan.findingsRef` points to this file. See [finding detail fields](finding-detail-fields.md) for optional evidence and analysis. |
| `coverage.json` | Reviewed surfaces, dispositions, verified source evidence and recorded limitations for the review. |
| `scan.review` inside the manifest | Additional excluded paths (`excludedPaths`) and the count of deferred review items (`deferredCount`) when recorded. |
| `report.md` | Human-readable report generated from the canonical documents. The [SARIF adapter](sarif-adapter.md) explains which fields survive export. |

See [final report paths](scan-artifacts.md#final-report-paths) for the directory layout and optional outputs. This bundle records immutable scan observations. It is not a workflow-state database: consumers must store mutable annotations, lifecycle decisions, external links, retention policy and synchronization state separately. Retention is an explicit consumer decision; producing a sealed bundle must not silently copy it into an archive.

## Manifest semantics

The manifest records `scan.completedAt` and a SHA-256 digest for each file in `scan.artifacts`. Each path appears exactly once. The manifest carries these digests and does not hash itself. Adapters read the sealed files and write reports or exports separately from the seal.

New manifests record the packaged skills and references in `scan.producer.instructionDigests`. This digest identifies the instructions shipped with the plugin. It is separate from the target snapshot and artifact hashes.

Timestamps are UTC ISO 8601 with the producer's native fractional precision. Stored text is unchanged by readers.

Earlier releases also wrote `scan.sealedAt` equal to `completedAt`. New scans do not write it; readers should ignore it when present and use `completedAt`.

`scan.status` records why the bundle was sealed:

| Status | Meaning |
| --- | --- |
| `completed` | The requested scan reached normal completion. |
| `failed` | The scan stopped after an unrecoverable failure; retained artifacts may be partial. |
| `canceled` | The scan stopped after an explicit cancellation; retained artifacts may be partial. |
| `interrupted` | The scan stopped before normal completion because execution was interrupted; retained artifacts may be partial. |

Only `completed` supports a completed-scan conclusion. For every stopped outcome, preserve retained findings and review state while treating absence of findings as inconclusive.

Optional `scan.warnings` records run-level diagnostics available when the bundle is sealed. SARIF exports include these messages alongside deferred-task reasons in `toolExecutionNotifications`; warnings do not change `executionSuccessful`, which follows `scan.status`.

### Stopped results

The plugin does not republish stopped scans. A failed or canceled scan keeps its retained artifacts and checkpoints for inspection, but completion is not retried against later work. Start a new scan with `previousScanId` when comparison is useful. A canceled scan cannot change its artifact set after cancellation.

## Target snapshots

The host resolves the target kind from the reviewed content: `git_worktree` for a checked-out Git workspace, `directory_snapshot` for a non-Git directory, `git_diff` for a Git-backed change set, and `git_revision` for an exact immutable Git tree. `inspect_target` returns the target facts recorded in the scan; semantic drafts omit host-owned target and scope metadata.

`targetId` identifies the stable repository or workspace. The host derives it from a sanitized canonical absolute remote URL when one exists, otherwise from a stable local workspace identity. Remote credentials, query parameters, fragments and tokens are never persisted.

A snapshot digest is computed by the host from a deterministic representation of the reviewed content and encoded as `codex-security-snapshot/v1:sha256:<64 lowercase hex characters>`. Workbench-backed drafts do not compute it. Previously sealed manifests retain their recorded digest.

## Finding identity

Each authored finding includes:

- stable `ruleId`: vulnerability class or generated rule family
- stable `identity.anchor`: semantic root-control anchor
- optional `identity.instance`: independently attackable sibling instance

Use lowercase slugs for all three. Keep them stable across nearby line movement and file renames. Finalization derives `fingerprints.primary` from target ID, rule ID, anchor and instance; `findingId` from the fingerprint; and `occurrenceId` from scan ID and fingerprint.

Do not put line numbers in `identity.anchor`. When two sibling vulnerabilities share a rule and semantic anchor, give them distinct stable `identity.instance` values. Fingerprint matching is a reconciliation signal, not proof that two findings are equivalent; treat ambiguous matches as unresolved.

When a finding has multiple affected locations, label the vulnerable control location `root_control` when one is known. Adapters keep the first `root_control` location first and otherwise fall back to the first affected location, while preserving every distinct entry point, wrapper, sink and code-evidence occurrence.

## Rule ID policy

`ruleId` identifies a stable vulnerability family, not a per-scan finding. Prefer `<primary-category>.<stable-control-family>`, for example:

- `path-traversal.archive-extraction`
- `authorization-bypass.object-update`
- `sql-injection.query-builder`

Use CWE taxonomy separately. Do not include file names, line numbers, scan IDs or display numbering in `ruleId`.

## Review state

New scans publish `scan-manifest.json`, `findings.json` and `coverage.json`. The manifest owns scan identity, mode and configured scope. `scan.review.excludedPaths` records exclusions for comparisons. `scan.review.deferredCount` counts active deferred items at publication. Older manifests without the count have unknown deferred work. A positive count appears in the generated report and SARIF without the checkpoint details. These values do not measure the percentage of files read.

A Deep parent retains configured paths and notes from accepted reviews. Worker IDs distinguish each review's surfaces and deferred items. Receipt references point to the original evidence. Merging duplicate findings preserves pending review work. If the discovery deadline arrives before a review finishes, the host preserves valid checkpoint findings and pending work with the deadline reason.

Pass `reviewState` to `codex_security_record_scan_draft`; do not author canonical files by hand. Comparison uses the later scan's execution status, configured scope and additional exclusions before classifying an absent finding as resolved.

### Scan modes and inventory

`scan.mode` records the requested review workflow:

| Mode | Meaning |
| --- | --- |
| `repository` | Repository-wide scan |
| `scoped_path` | Scan limited to explicitly requested paths |
| `diff` | Git-backed change-set scan when no more specific mode applies |
| `commit` | Commit compared with its resolved baseline |
| `branch_diff` | Branch or pull-request change set compared with its baseline |
| `working_tree` | Staged or unstaged local changes |
| `deep_repository` | Exhaustive repeated repository-wide scan |

The host enumerates the reviewed inventory. A whole-repository Deep scan records `deep_repository`; a Standard scan records the matching narrower mode.

### Detailed review state

Drafts and checkpoints list reviewed surfaces, exclusions and follow-up work; the terminal manifest carries execution status.

Map candidate outcomes into surface dispositions in this order:

| Completed surface condition | Disposition |
| --- | --- |
| At least one `reportable` row | `reported` |
| Otherwise, at least one `deferred` row | `needs_follow_up` |
| Otherwise, at least one `suppressed` row | `rejected` |
| Otherwise, an applicable surface was checked and no candidate survived | `no_issue_found` |
| Otherwise, the surface is not applicable | `not_applicable` |

Record each explicit exclusion with a `pattern` and `reason`. Record each deferred unit with a stable `id`, a `reason` and optional `paths` or `surfaceIds`.

Receipt references must point to regular non-symlink files under `artifacts/`. `scan.review` retains additional exclusions for adapters and comparison.

## Canonical report semantics

The manifest, findings and coverage are the semantic inputs to report generation. Producers must not author `report.md`; completion deterministically projects it after validating the canonical seal. The report is an unsealed downstream projection and can be regenerated without changing canonical JSON or evidence artifacts.

Record report-specific semantics without duplicating data:

- `scan.scope`: optional narrative summary, reviewed artifact names, runtime/test status, validation mode, scan context and limitations. Include/exclude paths remain the authoritative boundaries.
- `scan.threatModel`: structured summary plus assets, trust boundaries, attacker capabilities, security objectives and assumptions, or `{ "format": "markdown", "content": "<exact model text>" }` for a retained document. Optional model `scope` and `origin` identify the modeled paths and source separately from scan scope.
- finding `validation`: validation method, direct evidence, counterevidence and the conclusion used by the report.
- finding `codeEvidence`: stable, exact source snippets with labels, locations, language and explanations; `rootCause`, `validation` and `attackPath` select snippets through `evidenceRefs`.
- finding `rootCause`: the violated invariant and the code that breaks it.
- finding `attackPath.dataflow`: source, transformations, sink, outcome and a concise source-to-sink narrative.
- finding `attackPath.reachability`: attacker, entry point, preconditions, outcome and a concise reachability narrative.
- finding `severity`: the assigned level plus rationale and the concrete evidence that would raise or lower it.
- finding remediation: the minimal fix string plus optional tests and preventive controls.

These fields are optional for compatibility with existing v1 artifacts. When omitted, completion emits deterministic fallback text derived from the remaining canonical JSON. It never reads an existing report to recover missing semantics.

## Schemas

New completed findings must match the [findings schema](../schemas/findings.schema.json). Completion rejects legacy field aliases, malformed optional details and invalid semantic slugs instead of repairing them. Historical sealed reports are readable through the current schemas.

- [Scan manifest schema](../schemas/scan-manifest.schema.json)
- [Findings schema](../schemas/findings.schema.json)
- [Coverage schema](../schemas/coverage.schema.json)

V1 consumers ignore unknown properties for forward compatibility. Producers must still validate documented fields and should not emit undocumented properties casually.
