---
name: optimize-container
description: Review a Dockerfile migration or run an explicitly requested container optimization demo with a compatible Codex Security CLI.
disable-model-invocation: true
---

# Optimize a container image

Use this workflow only when the user selects it. Identify a trusted, separately installed Codex Security CLI and Node.js 22 or newer outside the target repository. Read the workflow supplied by that CLI with `codex-security optimize-container --experimental --skill`. If the command is unavailable, report the missing prerequisite and stop.

Before any build or execution, obtain approval for a disposable, resource-limited Linux Docker environment. Use an explicit local socket, empty private Docker configuration and isolated build context with no credentials. Do not deploy, publish images or operate on production data.

For a requested demo, use the CLI's experimental demo in that environment and report which checks ran. For an application migration, agree on required operations first. Test each operation against the original image and one matched production and development pair on the same architecture. Use concrete assertions on service output, including rare operations. Check replacement and persisted data upgrades separately using disposable volumes.

Record immutable image IDs, probes, size changes, runtime identity and unanswered questions. Retain dependencies for untested features. Preserve the original unless all required checks pass and the user requests a change. Clean up only resources created for this run.
