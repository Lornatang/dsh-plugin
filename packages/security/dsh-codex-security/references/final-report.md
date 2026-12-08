# Final Scan Results

The canonical inputs are `scan-manifest.json`, `findings.json` and `coverage.json`. The host validates and seals those documents and their evidence, then projects `report.md`. Do not author or repair that report, parse it back into findings, or use it to fill gaps in canonical evidence. Follow `artifact-storage.md` for retained files.

## Ownership and submission

The parent that started a Standard, prompt-only or diff scan submits the draft with `codex_security_record_scan_draft({ scanId, scope?, threatModel?, findings, reviewState, complete? })` and finalizes it with `codex_security_complete_scan`.

A Deep worker submits checkpoints and its final result through its bound draft tool; the Deep coordinator owns aggregation and completion. Never call completion for another owner's scan.

Checkpoint findings, pending candidates and the threat model with `complete: false`. An accepted `complete: true` draft ends submission and does not claim review completion by itself: completion validates existing artifacts and fails if required work is missing. Do not claim completion or finish the scan goal until finalization succeeds and the generated report exists.

## Finding semantics

Use `finding-detail-fields.md` for rich fields. Supply:

- An evidence-supported lowercase vulnerability-family `ruleId`, `taxonomy.category`, known `taxonomy.cwe` values (or `[]`), and genuine `provenance.source`. Use `local_plugin` only for findings this plugin discovered; preserve worker/source provenance and candidate identity.
- Verified source locations, including the broken control or sink and materially affected entry points or concrete implementations. Preserve independently vulnerable instances. Group observations only when they share the broken control and remediation, not merely a CWE.
- A concise summary, root cause, validation basis, attacker dataflow and reachability, calibrated severity and confidence, counterevidence, and practical remediation. Classify by the primary broken control; describe secondary impacts without inventing additional vulnerabilities.
- Nonempty exact snippets in `codeEvidence` when supplied, with valid evidence references. Retain the analysis and code that establish the claim rather than repeating a location table in prose.
- `severity.changeConditions` as one nonempty string when present. Keep `remediation` a string; `remediationTests` and `preventiveControls` are arrays of strings.

Use `scope` for reviewed context, artifacts, runtime/test status, validation mode and limitations. Preserve the completed canonical `threatModel`, including source citations and uncertainty; do not reconstruct it from the final findings. A supplied or completed Markdown model is retained as `{ "format": "markdown", "content": "<exact model text>" }`.

The generated `report.md` counts informational findings and omits their details. Read those findings in `findings.json` or export them as SARIF or CSV.

## Review state and pending work

Keep unfinished requested work and essential in-scope proof gaps in `reviewState.deferred`. Retain optional follow-up in `reviewState.openQuestions`. These notes are checkpoint bookkeeping, not measured file coverage, and do not change the scan outcome.

Standard and diff drafts use `{ surfaces, explicitExclusions, deferred }`. Give surfaces meaningful labels and schema-defined dispositions, preserving saved surface IDs in updates. Retain reasons and evidence for rejected, not-applicable and follow-up work. Open questions may be strings or `{ question, followUpPrompt? }` objects.

For a material invariant, use a stable surface `id`, an `invariant` stating what must hold, and `notes` explaining the decisive fact or remaining gap. For a closed unit, add `sourceEvidence` with `{ path, startLine, endLine, excerpt }` references. Use exact complete lines from the reviewed inventory and LF between lines. If the decisive fact is unavailable, use `needs_follow_up`, describe what is missing, and use an empty `sourceEvidence` array when no relevant lines exist. Completion checks source ranges and retains their digests. Source verification establishes the citation; the stated reasoning supports the disposition.

The report shows files enumerated, unique files delivered to workers when the host has that data, and the number of focused records with verified source and a disposition. Results from different workers remain separate records.

Preserve each saved deferred `id` or `candidateId`, use each deferred ID once, and reuse IDs from the zero-based input row in `assignedSurfaces` or `assignedDeferred`. Omitting a saved task from the final draft does not close it. Close a generic saved task with `reviewState.resolvedDeferred: [{ id, reason }]`; keep unfinished tasks deferred and update linked surfaces by ID. Candidate-linked tasks close through findings or terminal dispositions. Deep parents close worker tasks through the coordinator result.

Completion assigns IDs to new surfaces and derives a finding's identity when omitted. Review notes do not measure file coverage; do not add reviewed-surface tables or file-coverage claims to the report. Omit host-owned target/scope metadata, `reviewState.inventoryStrategy`, `reviewState.receiptRefs`, and each active finding's `findingId`, `occurrenceId` and `fingerprints` from semantic drafts.

For compact diff candidates, map recorded outcomes in this order:

1. Validation `reportable` and attack-path `reportable`: finding, with its distinct instance and all relevant locations.
2. Either phase `deferred`: `needs_follow_up` surface and deferred work with the proof gap.
3. Validation `not_applicable`: `not_applicable` coverage.
4. Validation `suppressed` or attack-path `ignore`: `rejected` coverage.

A missing required phase record remains unresolved with its available evidence. Do not add another reconciliation pass or duplicate phase receipts.

## Optional documents

Detailed vulnerability writeups and hardening proposals are derived, unsealed outputs, not prerequisites for completing a scan. When produced within a running scan, record `finding.writeup.reportPath` as `findings/<slug>/<slug>.md`; hardening documents belong under `hardening/`. Do not add them to the canonical seal or infer that design guidance fixes a finding. Later requests use separate deliverables rather than editing sealed results.

## Errors and recovery

An input-validation rejection makes no draft write. Correct the rejected fields in the same draft, preserving valid evidence and pending work, then resubmit. Do not repeat an unchanged failing request or blindly retry an ambiguous transport or write failure.

For a required artifact or completion failure, preserve and report the actual diagnostic. Resolve a recoverable cause only when the tool state makes retry safe; do not claim a final report, a no-findings conclusion or a successful structured result while completion remains unresolved. Preserve the durable scan for continuation rather than canceling or failing it merely because assembly is blocked. Do not resubmit an accepted final draft.

After completion, report the report path, finding counts by severity, reviewed scope and explicit exclusions. State that the review was static unless runtime evidence was actually collected. If coverage is partial, say so and list the unresolved questions; never describe a partial scan as clean.
