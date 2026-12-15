---
name: cloud-findings
description: Read existing OpenAI Codex Security Cloud findings and scan status using a connected official read tool.
---

# Read existing Cloud findings

Discover the available official Codex Security Cloud integration and use its current tool schemas. Resolve the signed-in account, selected repository and exact record identifiers before reading. For account or scope ambiguity, ask the user to select the relevant account or repository.

Use only read operations for this workflow. Preserve requested filters and cursors, report partial results, and inspect a selected finding before summarizing its recorded evidence or status. Keep scan completion, validation, assignment and confidence separate in the report. Use the grouped finding's own confidence: show **Unassessed** for `null` or `unassessed`, and treat only the legacy combination `low` with the exact rationale "The legacy commit scan does not provide normalized finding confidence." as unassessed. Preserve other low scores, report missing confidence in a partial response as unknown, never infer confidence from a visible observation's source, and keep unassessed findings in severity counts and lists when excluding low-confidence findings. If no authenticated official reader is available, explain that dependency and analyze any existing export the user provides. Never infer Cloud data from a local scan or request credentials in chat.
