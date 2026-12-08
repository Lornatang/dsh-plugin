# Artifact Storage

Use these rules for every retained file in a Codex Security scan. The host owns the scan directory; obtain it from scan state and never construct or guess a physical path.

## Scan ownership

Start the scan with the matching tool before writing anything:

- `codex_security_start_standard_scan` for a repository, scoped-path, diff, commit, branch or working-tree review;
- `codex_security_start_prompt_only_scan` when no threat model or previous scan should be copied;
- `codex_security_start_deep_scan` for an exhaustive repeated repository review; its coordinator owns worker setup.

Preserve the returned `scanId`. All artifact tools take it.

Canonical structured state is written by the scan tools: discovery candidates, validations, attack paths, semantic drafts, review items, checkpoints and completion. Never replace those documents with hand-authored files, and never author `report.md`.

## Where files live

Layout next to the plugin's configured `stateDir`:

```text
<stateDir>/repositories/<repoKey>/scans/<scanId>/
```

- `repoKey`: first 16 lowercase hex characters of the SHA-256 of the resolved target root.
- `scanId`: `cs_` followed by 24 hex characters.
- `stateDir`: plugin config value; defaults to `data/codex-security` beside the DSH profile's `cordis.patch.yml`.

A scan directory contains the sealed outputs `scan-manifest.json`, `findings.json`, `coverage.json`, `sarif.json` and `report.md`, plus host-generated `threatmodel.md`, internal candidate/validation/attack-path/review journals, `checkpoints/`, and any artifacts saved through the tools. Do not edit files in this directory directly.

## Save and read artifacts

Use `codex_security_save_artifact({ scanId, path, content, mediaType? })` for retained evidence and optional documents. `path` is a portable relative POSIX name under `artifacts/`, `findings/` or `hardening/`; `report_validation.md` is also accepted. Internal names, sealed names and path escapes are rejected.

Use `codex_security_read_artifact({ scanId, path, limit? })` to read it back. Reads are bounded; request more only when the returned truncation says so.

Threat model: pass `{ "format": "markdown", "content": "<exact text>" }` (or the structured object) as `threatModel` to `codex_security_record_scan_draft` or `codex_security_update_scan_context`. The host projects `threatmodel.md` from the canonical value; the file name is reserved and cannot be saved through the artifact tool.

Completed scans cannot be modified. A later `save_artifact` or draft write fails once the scan is sealed.

## Evidence and retention

Every evidence reference in a finding or review surface must point to a regular, non-symlink file inside the scan directory's `artifacts/` tree. Save actual PoC input, output or log bytes; do not transcribe them. If a command produced a file outside the scan directory, import its bytes with the save tool when the final record needs them. Do not retain dependency or build trees without a reason.

Do not put credentials or live secrets into retained artifacts. Redact secret material before saving.

## Completed results

Completion validates every canonical document in memory, publishes the sealed files atomically, records a SHA-256 digest for each in `scan-manifest.json`, and marks the scan completed. Export with `codex_security_export_findings`; exports never overwrite an existing file and refuse paths inside scan storage. Later write-ups or hardening proposals are separate deliverables, not edits to a sealed scan.
