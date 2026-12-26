import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

export function validateReference(dir) {
  const root = process.env.CODEX_SECURITY_REFERENCE_ROOT
  if (!root) return
  const args = [join(root, 'mcp', 'helpers.mjs'), '--helper', 'validate-scan-contract', '--scan-dir', dir]
  assert.equal(JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8' })).status, 'valid')
}
