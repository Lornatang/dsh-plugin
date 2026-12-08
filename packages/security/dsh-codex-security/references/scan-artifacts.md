# Scan Artifact Paths

The host owns the scan directory. This reference describes the relative layout you may use for supporting evidence; never derive the physical path. Follow `artifact-storage.md` for storage and immutability rules.

## Base paths

Relative to the scan directory:

- `artifacts/<phase>/...` — review evidence, normalized inventories and phase notes
- `artifacts/02_discovery/validation_artifacts/<candidate_id>/` — optional PoC inputs, outputs or logs
- `findings/<slug>/<slug>.md` — optional per-finding writeup recorded through `writeup.reportPath`
- `hardening/hardening.md` — optional structural hardening portfolio
- `report_validation.md` — validation notes when report validation failed

Phase folder names such as `artifacts/01_context`, `02_discovery`, `03_coverage`, `04_reconciliation` and `05_findings` are an optional convention. They are not required by the plugin and do not affect completion.

## Canonical documents

The sealed outputs are `scan-manifest.json`, `findings.json`, `coverage.json`, `sarif.json` and `report.md`, plus `threatmodel.md` when a threat model was recorded. `report.md` is projected at completion; do not author it. Internal journals such as `candidates.json`, `validations.json`, `attack-paths.json` and `review-items.json` are written by the scan tools; read them through the tools rather than editing them.

## Threat model

Pass the model as `threatModel` to `codex_security_record_scan_draft` or `codex_security_update_scan_context`. The host projects `threatmodel.md` from the canonical value. A historical `artifacts/01_context/threat_model.md` may exist in older scans; use it only when the canonical model is absent, without renaming or rewriting it.

## Discovery, validation and attack paths

Standard and prompt-only scans record candidates with `codex_security_record_discovery_candidates`, validate them with `codex_security_record_candidate_validations`, and record attack-path decisions with `codex_security_record_candidate_attack_paths`. The tool payloads and disposition rules are in `skills/security-scan/SKILL.md` and `skills/security-diff-scan/SKILL.md`.

- Candidate rows carry a stable `candidateId`, source locations, rule and counterevidence. Validation adds one outcome per row: `reportable`, `suppressed`, `not_applicable` or `deferred`, with method, confidence, evidence and the remaining uncertainty.
- Attack-path analysis adds one decision per `reportable` or `deferred` row: `reportable`, `ignore` or `deferred`, with dataflow, reachability, impact, likelihood, severity and proof gap.
- Optional validation artifacts are created only for real PoCs, crafted inputs or logs. Do not create placeholder per-candidate directories or narrative reports.

Deep scans run Standard-style audits in workers. Each worker saves findings and pending work with `complete: false`, then submits its final result through its bound draft tool. The coordinator compares accepted results, merges duplicates only when one narrow repair covers both, records comparison failures, and writes the aggregated parent draft. If a deadline arrives first, the coordinator retains the reason and any saved findings or pending review. See `scan-contract.md` for field definitions.

## Final report paths

| Output | Path |
| --- | --- |
| Canonical scan receipt and findings | `scan-manifest.json` and `findings.json` |
| Coverage document | `coverage.json` |
| Readable report | `report.md` |
| Threat model, when recorded | `threatmodel.md` |
| Optional detailed finding write-up | `findings/<slug>/<slug>.md` |
| Optional structural hardening portfolio | `hardening/hardening.md` |
| Report validation notes | `report_validation.md` |
| SARIF projection | `sarif.json` |

`scan.review.excludedPaths` records additional exclusions used by comparison. See `scan-contract.md#canonical-documents`.

## Draft submission and retrieval

Submit Standard and diff drafts through `codex_security_record_scan_draft({ scanId, scope?, threatModel?, findings, reviewState, complete? })`. Deep workers use their bound draft tool; the coordinator writes the aggregated parent draft. Retrieve a completed scan with `codex_security_get_scan({ scanId })` and export only when the user requests it.

## Fix-finding paths

Fix-finding can run standalone or against an existing scan. Keep its report outside the numbered scan phases, for example `artifacts/fix_report.md`, and never modify a sealed scan.

## Placement rules

- Put supporting evidence under `artifacts/`; save it with `codex_security_save_artifact`.
- Do not author the final `report.md`. Put scan-level semantics in the canonical documents; per-finding prose and hardening are optional derived documents.
- Keep the full scan bundle together under the scan directory.
