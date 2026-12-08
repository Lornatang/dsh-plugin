# Scan Runtime

Use the host's subagent tool for optional Standard and diff delegation. A worker must be spawned successfully and come back with a result before its work counts as coverage. Configured capacity is a maximum, not a required number of workers.

When delegation is unavailable or a worker cannot start, continue the assigned review in the parent. Account for every authorized file and security question and report actual coverage gaps. Do not inspect or edit persistent DSH configuration to enable optional workers. Apply relevant `SECURITY.md` guidance; its absence does not block source review.

For a host-backed diff scan, use the authoritative scan context returned by the scan tools before starting architecture mapping. The host still validates ownership, target, scope and sandbox permissions. Deep Scan's coordinator owns its worker setup and progress; it does not depend on the parent thread's delegation tools.

A scan from an older plugin version may have no recorded owner. The workbench can still display it, and a conversation can continue it once the host attaches the scan.

## Deep workers

Deep workers are started by the plugin through the DSH subagent provider with the restricted `codex-security-deep-worker-v1` preset. They do not use the parent's general-purpose subagents, cannot start or complete scans, and return structured results to the coordinator. See `scan-prologue.md`.
