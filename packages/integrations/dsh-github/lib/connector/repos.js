import { GithubError, github, part, pathOf, repository, webUrl } from './api.js';
import { opt, bool, display, full, id, ok, read, selected, selector, short, str, write, z } from './tools.js';
const encoding = z.enum(['utf-8', 'base64']).optional();
const decoder = new TextDecoder('utf-8', { fatal: true });
function extract(bytes, format = 'utf-8', start = 1, end) {
    if (end !== undefined && end < start)
        throw new Error('end_line precedes start_line');
    if (start === 1 && end === undefined)
        return format === 'base64' ? bytes.toString('base64') : decoder.decode(bytes);
    const text = decoder.decode(bytes).split(/\r?\n/).slice(start - 1, end).join('\n');
    return format === 'base64' ? Buffer.from(text).toString('base64') : text;
}
async function contents(api, path, query, format = 'utf-8', start, end) {
    const data = await api.json(path, { query });
    if (Array.isArray(data))
        return data;
    const bytes = data.encoding === 'base64' && data.content !== undefined
        ? Buffer.from(data.content, 'base64')
        : await api.raw(path, 'application/vnd.github.raw+json', query);
    return { content: extract(bytes, format, start, end), sha: data.sha, encoding: format, display_url: data.html_url,
        display_title: decodeURIComponent(path.split('/').at(-1)), git_lfs_pointer: bytes.subarray(0, 50).toString().startsWith('version https://git-lfs.github.com/spec/v1') };
}
// Only expose GET routes for repository work. Never proxy an arbitrary API URL.
const allowed = /^(?:labels|branches|issues|pulls|commits|statuses|releases|rulesets|compare|git\/(?:blobs|commits|refs|ref|matching-refs|tags|trees)|actions\/(?:runs|artifacts|jobs|workflows))(?:\/|$)/;
const queryKeys = new Set(['ref', 'page', 'per_page', 'state', 'sort', 'order', 'direction', 'since', 'until', 'q', 'sha', 'path',
    'head', 'base', 'head_sha', 'name', 'event', 'branch', 'actor', 'status', 'recursive', 'labels', 'assignee', 'author', 'creator', 'filter', 'created']);
async function fetchUrl(api, value) {
    const url = webUrl(value);
    const query = {};
    for (const [key, v] of url.searchParams) {
        if (!queryKeys.has(key))
            throw new Error('Unsupported GitHub query parameter');
        query[key] = v;
    }
    const segments = url.pathname.slice(1).replace(/\/$/, '').split('/').map(item => decodeURIComponent(item));
    if (segments.some(item => item.includes('/') || item.includes('\\')))
        throw new Error('Ambiguous GitHub URL');
    const rest = url.hostname === 'api.github.com';
    const raw = url.hostname === 'raw.githubusercontent.com';
    if (!rest && !raw && url.origin !== github)
        throw new Error('Unsupported GitHub URL');
    const meta = display(decodeURIComponent(url.pathname.slice(1)), url.href);
    if (rest && /^\/search\/(code|issues)$/.test(url.pathname)) {
        const data = await api.json(url.pathname, { query });
        return { ...meta, content: JSON.stringify(data), structuredContent: data };
    }
    if (rest && segments.shift() !== 'repos')
        throw new Error('Unsupported GitHub API resource');
    const [owner, repo, ...tail] = segments;
    if (!owner || !repo)
        throw new Error('Expected a repository URL');
    const root = repository(owner + '/' + repo);
    let refParts;
    let directory = false;
    if (!rest) {
        if (raw)
            tail.unshift('blob');
        if (tail[0] === 'blob' || tail[0] === 'tree' || tail[0] === 'raw') {
            directory = tail[0] === 'tree';
            if (tail[1] === 'refs' && (tail[2] === 'heads' || tail[2] === 'tags'))
                tail.splice(1, 2);
            const ref = tail[1];
            if (!ref)
                throw new Error('Missing ref');
            refParts = tail.slice(1);
            query.ref = ref;
            tail.splice(0, 2, 'contents');
        }
        else if (tail[0] === 'pull')
            tail[0] = 'pulls';
        else if (tail[0] === 'commit')
            tail[0] = 'commits';
    }
    const path = tail.length ? root + '/' + pathOf(tail.join('/')) : root;
    if (tail[0] === 'contents' || tail[0] === 'readme') {
        const lines = /^#L(\d+)(?:-L?(\d+))?$/.exec(url.hash);
        const start = lines ? Number(lines[1]) : undefined;
        const end = lines ? Number(lines[2] ?? lines[1]) : undefined;
        let target = path;
        for (let length = 2;; length++) {
            try {
                const data = await contents(api, target, query, 'utf-8', start, end);
                return { ...meta, content: Array.isArray(data) ? JSON.stringify(data) : data.content, structuredContent: Array.isArray(data) ? { entries: data } : data };
            }
            catch (error) {
                // GitHub web links have no delimiter between a ref containing slashes
                // and the file path. Only a missing resource permits another split.
                if (!(error instanceof GithubError) || error.status !== 404 || !refParts ||
                    length > Math.min(10, refParts.length - (directory ? 0 : 1)))
                    throw error;
                query.ref = refParts.slice(0, length).join('/');
                target = root + '/contents' + refParts.slice(length).map(name => '/' + part(name)).join('');
            }
        }
    }
    if (tail.length && !allowed.test(tail.join('/')))
        throw new Error('Unsupported GitHub API resource');
    const result = await api.json(path, { query });
    return { ...meta, content: JSON.stringify(result), structuredContent: Array.isArray(result) ? { items: result } : result };
}
const file = { ...full, path: str, message: str, branch: opt(str) };
async function changeFile(api, input) {
    const { content, branch, message, sha } = input;
    const result = await api.json(repository(input.repository_full_name) + '/contents/' + pathOf(input.path), {
        method: content === undefined ? 'DELETE' : 'PUT',
        body: { message, branch, sha, content: content === undefined ? undefined : Buffer.from(content).toString('base64') },
    });
    return { commit_sha: result.commit.sha, ...(sha && result.content ? { content_sha: result.content.sha } : {}) };
}
export const repos = [
    read('fetch', 'Read a GitHub URL for a repository, branch, file, directory, PR, issue, commit, workflow run, release, ruleset, labels or code or issue search. Blob links accept #L2-L10.', { url: str }, (api, a) => fetchUrl(api, a.url)),
    read('get_repo', 'Get repository metadata, default branch and permissions by owner/name, URL or ID.', selector, async (api, a) => {
        const data = await api.json(selected(a));
        return { ...data, id: String(data.id), master_branch: data.default_branch, repository_full_name: data.full_name };
    }),
    read('get_repo_collaborator_permission', 'Get the effective repository permission for a collaborator.', { ...full, username: str }, async (api, a) => {
        const result = await api.json(repository(a.repository_full_name) + '/collaborators/' + part(a.username) + '/permission');
        return { permission: result.permission };
    }),
    read('fetch_file', 'Read a file at a ref or default branch. Lines are 1-based and inclusive. Use base64 for binary data. Returns the current blob SHA for edits.', { ...full, path: str, ref: opt(str), encoding, start_line: opt(id), end_line: opt(id) }, async (api, a) => {
        const file = await contents(api, repository(a.repository_full_name) + '/contents/' + pathOf(a.path), { ref: a.ref }, a.encoding, a.start_line, a.end_line);
        if (Array.isArray(file))
            throw new Error('Expected a file. Use fetch to list a directory.');
        return file;
    }),
    read('fetch_blob', 'Read Git blob text by SHA.', { ...full, blob_sha: str }, async (api, a) => {
        const blob = await api.json(repository(a.repository_full_name) + '/git/blobs/' + part(a.blob_sha));
        return { content: blob.encoding === 'base64' ? decoder.decode(Buffer.from(blob.content, 'base64')) : blob.content };
    }),
    read('fetch_commit', 'Inspect one commit and its file patches.', { ...short, commit_sha: str }, async (api, a) => {
        const commit = await api.json(repository(a.repo_full_name) + '/commits/' + part(a.commit_sha));
        return { ...display(commit.commit.message.split('\n')[0] ?? commit.sha, commit.html_url), commit,
            diff: commit.files?.map(f => 'diff --git a/' + f.filename + ' b/' + f.filename + '\n' + (f.patch ?? '')).join('\n') };
    }),
    read('compare_commits', 'Compare two refs, including merge base, ahead/behind counts and file changes.', { ...short, base: str, head: str }, async (api, a) => {
        const path = repository(a.repo_full_name) + '/compare/' + part(a.base) + '...' + part(a.head);
        const { commits, ...comparison } = await api.json(path);
        return { ...comparison, base: a.base, head: a.head, repository_full_name: a.repo_full_name, too_large: Array.isArray(comparison.files) && comparison.files.length >= 300 };
    }),
    write('create_file', 'Commit a new file with complete UTF-8 content on an existing branch.', { ...file, content: z.string() }, changeFile),
    write('update_file', 'Replace a file using its current blob SHA and complete UTF-8 content.', { ...file, content: z.string(), sha: str }, changeFile),
    write('delete_file', 'Delete a file by current blob SHA and commit the deletion.', { ...file, sha: str }, changeFile),
    write('create_branch', 'Create a branch from exactly one base_ref or commit sha.', { ...full, branch_name: str, base_ref: opt(str), sha: opt(str) }, async (api, a) => {
        if (!!a.base_ref === !!a.sha)
            throw new Error('Provide exactly one of base_ref and sha');
        const root = repository(a.repository_full_name);
        const sha = a.sha ?? (await api.json(root + '/commits/' + part(a.base_ref))).sha;
        await api.json(root + '/git/refs', { method: 'POST', body: { ref: 'refs/heads/' + a.branch_name, sha } });
        return { branch: a.branch_name };
    }),
    write('create_blob', 'Store a UTF-8 or base64 Git blob and return its SHA.', { ...full, content: z.string(), encoding }, async (api, a) => {
        const { sha } = await api.json(repository(a.repository_full_name) + '/git/blobs', { method: 'POST', body: { content: a.content, encoding: a.encoding ?? 'utf-8' } });
        return { sha };
    }),
    write('create_tree', 'Create a Git tree with path, mode, type and sha or content entries. Use null sha to delete a path.', { ...full, base_tree_sha: opt(str), tree_elements: z.array(z.looseObject({ path: str })).min(1) }, async (api, a) => {
        const { sha } = await api.json(repository(a.repository_full_name) + '/git/trees', { method: 'POST', body: { base_tree: a.base_tree_sha, tree: a.tree_elements } });
        return { sha };
    }),
    write('create_commit', 'Create a Git commit object from a tree and ordered parent SHAs. This does not move the branch.', { ...full, message: str, parent_sha: str, tree_sha: str, additional_parent_shas: opt(z.array(str)) }, async (api, a) => {
        const { sha } = await api.json(repository(a.repository_full_name) + '/git/commits', {
            method: 'POST', body: { message: a.message, tree: a.tree_sha, parents: [a.parent_sha, ...a.additional_parent_shas ?? []] },
        });
        return { sha };
    }),
    write('update_ref', 'Move a branch. Supply expected_sha for an atomic lease. Inspect the head before retrying a rejected update.', { ...full, branch_name: str, sha: str, force: bool, expected_sha: opt(str) }, async (api, a) => {
        const root = repository(a.repository_full_name);
        if (/^0+$/.test(a.sha))
            throw new Error('Ref deletion is not supported');
        if (a.expected_sha) {
            const { node_id } = await api.json(root);
            await api.graphql('mutation($input:UpdateRefsInput!) { updateRefs(input:$input) { clientMutationId } }', { input: { repositoryId: node_id, refUpdates: [{ name: 'refs/heads/' + a.branch_name, beforeOid: a.expected_sha, afterOid: a.sha, force: !!a.force }] } });
        }
        else {
            await api.json(root + '/git/refs/heads/' + pathOf(a.branch_name), { method: 'PATCH', body: { sha: a.sha, force: !!a.force } });
        }
        return ok;
    }),
];
