import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
export const PACKAGE_NAME = '@lornatang/dsh-codex-security';
export const PLUGIN_NAME = 'codex-security';
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
export const ROUTE_PREFIX = '/plugins/codex-security';
// Hash the shipped Markdown once, in the reference contract's UTF-8 path order.
function instructionDigest() {
    const root = fileURLToPath(new URL('../', import.meta.url));
    const files = ['skills', 'references'].flatMap(dir => readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
        .filter(file => file.isFile() && /\.md$/i.test(file.name))
        .map(file => relative(root, join(file.parentPath, file.name)).split(sep).join('/')));
    const hash = createHash('sha256');
    for (const file of files.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))) {
        hash.update(file).update('\0').update(createHash('sha256').update(readFileSync(join(root, file))).digest());
    }
    return 'sha256:' + hash.digest('hex');
}
export const PRODUCER = { name: PACKAGE_NAME, version: VERSION, instructionDigests: [instructionDigest()] };
export const SKILL_NAMES = [
    'security-scan', 'security-diff-scan', 'deep-security-scan', 'fix-finding',
    'verify-fix', 'triage-finding', 'threat-model', 'threat-model-visualize',
    'check-skills', 'cloud-findings', 'publish-findings', 'track-findings',
    'resolve-dependency-alert', 'vulnerability-writeup', 'assess-patch-risk', 'attack-path-analysis',
    'define-security-policy', 'finding-discovery', 'propose-security-hardening', 'validation',
    'encryption-pqc-audit', 'optimize-container', 'chain-findings', 'fix-finding-multipass', 'security-references',
];
export const TOOL_NAMES = [
    'codex_security_inspect_setup', 'codex_security_inspect_target',
    'codex_security_start_scan', 'codex_security_start_standard_scan', 'codex_security_start_prompt_only_scan', 'codex_security_start_deep_scan', 'codex_security_resume_deep_scan', 'codex_security_get_deep_scan_status',
    'codex_security_get_scan_context', 'codex_security_update_scan_context', 'codex_security_update_scan_progress',
    'codex_security_record_scan_draft', 'codex_security_record_discovery_candidates', 'codex_security_list_candidates',
    'codex_security_record_candidate_validations', 'codex_security_record_candidate_attack_paths',
    'codex_security_save_artifact', 'codex_security_read_artifact',
    'codex_security_complete_scan', 'codex_security_fail_scan', 'codex_security_cancel_scan',
    'codex_security_list_scans', 'codex_security_get_scan', 'codex_security_get_threat_model', 'codex_security_validate_patch_risk', 'codex_security_list_findings',
    'codex_security_set_finding_triage', 'codex_security_set_finding_remediation', 'codex_security_export_findings',
    'codex_security_prepare_review_items', 'codex_security_list_review_items', 'codex_security_update_review_item', 'codex_security_compare_scans',
];
