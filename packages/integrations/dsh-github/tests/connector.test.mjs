import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { test } from 'node:test'
import { GithubBridge } from '../lib/bridge.js'
import { Config } from '../lib/config.js'

// Public connector surface observed in Codex GitHub 0.1.13. '?' means optional.
const contract = `
add_comment_to_issue comment pr_number repo_full_name
add_issue_assignees assignees issue_number repository_full_name
add_issue_labels issue_number labels repository_full_name
add_reaction_to_issue_comment comment_id reaction repo_full_name
add_reaction_to_pr pr_number reaction repo_full_name
add_reaction_to_pr_review_comment comment_id reaction repo_full_name
add_review_to_pr action commit_id? file_comments? pr_number repo_full_name review?
compare_commits base head repo_full_name
convert_pull_request_to_draft pr_number repository_full_name
create_blob content encoding? repository_full_name
create_branch base_ref? branch_name repository_full_name sha?
create_commit additional_parent_shas? message parent_sha repository_full_name tree_sha
create_file branch? content message path repository_full_name
create_issue assignees? body? labels? milestone? repository_full_name title
create_pull_request base? base_branch? body? draft? head? head_branch? head_repo? issue? maintainer_can_modify? repository_full_name title?
create_tree base_tree_sha? repository_full_name tree_elements
delete_file branch? message path repository_full_name sha
dismiss_pull_request_review message review_id
download_user_content source_url? url
download_workflow_artifact artifact_id file_name? repo_full_name
enable_auto_merge merge_method? pr_number repository_full_name
fetch url
fetch_blob blob_sha repository_full_name
fetch_commit commit_sha repo_full_name
fetch_commit_workflow_runs commit_sha event? repo_full_name
fetch_file encoding? end_line? path ref? repository_full_name start_line?
fetch_issue issue_number repository_full_name? repository_id? repository_url?
fetch_issue_comments issue_number repo_full_name
fetch_pr pr_number repo_full_name
fetch_pr_comments pr_number repo_full_name
fetch_pr_file_patch path pr_number repo_full_name
fetch_pr_patch pr_number repo_full_name
fetch_workflow_job_logs job_id repo_full_name
fetch_workflow_job_steps job_id repo_full_name
fetch_workflow_run_artifacts name? repo_full_name run_id
fetch_workflow_run_jobs repo_full_name run_id
get_commit_combined_status commit_sha repo_full_name
get_issue_comment_reactions comment_id page? per_page? repo_full_name
get_pr_diff format? pr_number repo_full_name
get_pr_info pr_number repository_full_name
get_pr_reactions page? per_page? pr_number repo_full_name
get_pr_review_comment_reactions comment_id page? per_page? repo_full_name
get_profile
get_repo repository_full_name? repository_id? repository_url?
get_repo_collaborator_permission repository_full_name username
get_user_login
get_users_recent_prs_in_repo include_comments? include_diff? limit? repository_full_name state?
label_pr label pr_number repository_full_name
list_installations limit? manageable_only?
list_installed_accounts
list_pr_changed_filenames pr_number repo_full_name
list_pull_request_review_threads pr_number repo_full_name
list_pull_request_reviews pr_number repo_full_name
list_recent_issues top_k?
list_repositories include_search_index_status? owner? page_offset? page_size?
list_repositories_by_affiliation affiliation page_offset? page_size?
list_repositories_by_installation installation_id page_offset? page_size?
list_user_org_memberships
list_user_orgs
lock_issue_conversation issue_number lock_reason? repository_full_name
mark_pull_request_ready_for_review pr_number repository_full_name
merge_pull_request commit_message? commit_title? expected_head_sha? merge_method? pr_number repository_full_name
remove_issue_assignees assignees issue_number repository_full_name
remove_issue_label issue_number label repository_full_name
remove_pull_request_reviewers pr_number repository_full_name reviewers? team_reviewers?
remove_reaction_from_issue_comment comment_id reaction_id repo_full_name
remove_reaction_from_pr pr_number reaction_id repo_full_name
remove_reaction_from_pr_review_comment comment_id reaction_id repo_full_name
reply_to_review_comment comment comment_id pr_number repo_full_name
request_pull_request_reviewers pr_number repository_full_name reviewers? team_reviewers?
rerun_failed_workflow_run_jobs repo_full_name run_id
rerun_workflow_job job_id repo_full_name
resolve_review_thread thread_id
search org? query repository_name? topn?
search_branches cursor? owner page_size? query repo_name
search_commits order? org? query repository_full_name? repository_id? repository_url? sort? topn?
search_installed_repositories_streaming limit? next_token? option_enrich_code_search_index_availability? option_enrich_code_search_index_request_concurrency_limit? query
search_installed_repositories_v2 include_archived? include_search_index_status? installation_ids? limit? owner_prefix? page? query
search_issues order? query repository_full_name? repository_id? repository_url? sort? state? topn?
search_prs order? org? query repository_full_name? repository_id? repository_url? sort? state? topn?
search_repositories org? page? per_page? query topn?
unlock_issue_conversation issue_number repository_full_name
unresolve_review_thread thread_id
update_file branch? content message path repository_full_name sha
update_issue assignees? body? issue_number labels? milestone? repository_full_name state? state_reason? title?
update_issue_comment comment comment_id repo_full_name
update_pull_request base_branch? body? maintainer_can_modify? pr_number repository_full_name state? title?
update_ref branch_name expected_sha? force? repository_full_name sha
update_review_comment comment comment_id repo_full_name
`.trim().split('\n').map(line => line.split(' '))

const repo = 'octo/example'
const pr = { repo_full_name: repo, pr_number: 7 }
const full = { repository_full_name: repo }
const secret = 'secret-test-token'
const user = { login: 'octo', id: 2, name: 'Octo' }
const json = (data, headers) => Response.json(data, { headers })

async function fixture(t, handler, options = {}) {
  const fetch = globalThis.fetch
  const tools = new Map()
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input)
    const headers = new Headers(init.headers)
    const method = init.method ?? 'GET'
    if (url.origin === 'https://api.github.com') {
      assert.equal(headers.get('authorization'), 'Bearer ' + secret)
      if (url.pathname === '/user') return json(user)
    } else {
      assert.equal(headers.has('authorization'), false)
    }
    const call = { url, path: url.pathname, query: Object.fromEntries(url.searchParams), headers, method,
      body: init.body && JSON.parse(init.body), signal: init.signal, redirect: init.redirect }
    calls.push(call)
    if (!handler) throw new Error('unexpected request ' + url.pathname)
    return handler(call)
  }
  const bridge = new GithubBridge({
    register(tool) {
      assert.ok(!tools.has(tool.name))
      tools.set(tool.name, tool)
      return () => tools.delete(tool.name)
    },
    logger: { info() {}, warn() {}, error() {} },
  }, { ...Config({}), store: { current: {}, async patch() {}, async destroy() {} }, ...options })
  t.after(async () => { globalThis.fetch = fetch; await bridge.dispose() })
  const status = await bridge.connect({ source: 'token', token: secret })
  assert.equal(status.status, 'ready', status.error)
  const invoke = (name, args = {}, signal) => tools.get('mcp__github__' + name).execute(args, { signal })
  return { bridge, tools, invoke, calls, status }
}

test('default GitHub profile exposes the Codex input contract and marks every write for approval', async t => {
  const { bridge, tools, status, invoke } = await fixture(t)
  assert.equal(status.login, 'octo')
  assert.equal(status.toolMode, 'codex')
  assert.equal(tools.size, contract.length)
  for (const [name, ...args] of contract) {
    const key = 'mcp__github__' + name
    const tool = tools.get(key)
    assert.ok(tool?.description, name)
    assert.deepEqual(Object.keys(tool.parameters.properties).sort(), args.map(arg => arg.replace('?', '')).sort(), name)
    assert.deepEqual([...(tool.parameters.required ?? [])].sort(), args.filter(arg => !arg.endsWith('?')).sort(), name)
    assert.equal(bridge.requiresApproval(key), !/^(?:fetch|get|list|download|search|compare)(?:_|$)/.test(name), name)
  }
  assert.equal((await invoke('get_profile')).nickname, 'octo')
  assert.deepEqual(await invoke('get_user_login'), { login: 'octo', id: 2 })
  assert.doesNotMatch(JSON.stringify(status), /secret-test-token/)
  const held = tools.get('mcp__github__get_profile')
  await bridge.disconnect()
  assert.equal(tools.size, 0)
  await assert.rejects(held.execute({}, {}))
})

for (const options of [{ readOnly: true }, { approvalHook: false }]) {
  test('only read tools are visible with ' + JSON.stringify(options), async t => {
    const { tools } = await fixture(t, undefined, options)
    assert.ok(tools.has('mcp__github__get_pr_info'))
    for (const name of tools.keys()) assert.match(name, /^mcp__github__(?:fetch|get|list|download|search|compare)(?:_|$)/)
  })
}

test('fetch_file and URL line anchors preserve the blob SHA and exact ref', async t => {
  const { invoke, calls } = await fixture(t, () => json({
    type: 'file', sha: 'blob', content: Buffer.from('one\ntwo\nthree').toString('base64'), encoding: 'base64',
    html_url: 'https://github.com/octo/example/blob/main/a%20b.md',
  }))
  const file = await invoke('fetch_file', { ...full, path: 'a b.md', ref: 'feat/demo', start_line: 2, end_line: 2 })
  assert.equal(file.content, 'two')
  assert.equal(file.sha, 'blob')
  assert.equal(calls[0].path, '/repos/octo/example/contents/a%20b.md')
  assert.equal(calls[0].query.ref, 'feat/demo')
  const link = await invoke('fetch', { url: 'https://github.com/octo/example/blob/main/a%20b.md#L2-L3' })
  assert.equal(link.content, 'two\nthree')
  assert.equal(calls[1].query.ref, 'main')
})

test('unlisted URLs, traversal, sensitive resources and malformed input never reach GitHub', async t => {
  const { invoke, calls } = await fixture(t)
  for (const url of ['https://github.com.evil.test/octo/example', 'https://api.github.com/user', 'https://github.com@localhost/a/b',
    'https://api.github.com/repos/octo/example/actions/secrets', 'https://api.github.com/repos/octo/example/hooks',
    'https://api.github.com/repos/octo/example/pulls/1/%2f..%2fsecrets', 'http://github.com/octo/example']) {
    await assert.rejects(invoke('fetch', { url }))
  }
  await assert.rejects(invoke('fetch_file', { ...full, path: '../../secrets' }))
  await assert.rejects(invoke('create_branch', { ...full, branch_name: 'test', sha: 'deadbeef', base_ref: 'main' }))
  await assert.rejects(invoke('add_review_to_pr', { ...pr, action: 'REQUEST_CHANGES' }))
  await assert.rejects(invoke('create_pull_request', { ...full, title: 'x', head: 'one', head_branch: 'two', base: 'main' }))
  await assert.rejects(invoke('update_file', { ...full, path: 'a', message: 'b', content: 'c' }))
  assert.equal(calls.length, 0)
})

for (const mergeable of [true, false, null]) {
  test(`get_pr_info and fetch_pr preserve mergeable=${mergeable}`, async t => {
    const { invoke } = await fixture(t, ({ path, headers }) => {
      if (path === '/repos/octo/example/pulls/7') {
        if (headers.get('accept') === 'application/vnd.github.diff') return new Response('')
        return json({ number: 7, title: 'Update', html_url: 'https://github.com/octo/example/pull/7', mergeable })
      }
      if (path.endsWith('/comments') || path.endsWith('/reviews')) return json([])
      assert.fail(path)
    })
    const info = await invoke('get_pr_info', { ...full, pr_number: 7 })
    const details = await invoke('fetch_pr', pr)
    assert.deepEqual([info.mergeable, details.pull_request.mergeable], [mergeable, mergeable])
  })
}

test('PR patches include subsequent pages and discussion merges three timelines in chronological order', async t => {
  const { invoke } = await fixture(t, ({ path, query }) => {
    if (path.endsWith('/files')) return query.page === '2' ? json([{ filename: 'b', patch: '+b' }])
      : json([{ filename: 'a' }], { link: '<https://api.github.com/repos/octo/example/pulls/7/files?page=2>; rel="next"' })
    if (path === '/repos/octo/example/issues/7/comments') return json([{ id: 1, created_at: '2026-02-02' }])
    if (path === '/repos/octo/example/pulls/7/comments') return json([{ id: 2, created_at: '2026-01-01', path: 'src/index.ts' }])
    if (path.endsWith('/reviews')) return json([{ id: 3, submitted_at: '2026-02-03', state: 'APPROVED' }])
    assert.fail(path)
  })
  assert.deepEqual((await invoke('fetch_pr_patch', pr)).patches.map(x => x.filename), ['a', 'b'])
  assert.equal((await invoke('fetch_pr_file_patch', { ...pr, path: 'b' })).patch, '+b')
  assert.deepEqual((await invoke('fetch_pr_comments', pr)).comments.map(x => x.id), [2, 1, 3])
})

test('multi-line review comments, commit parents, file bytes and merge leases survive translation', async t => {
  const { invoke, calls } = await fixture(t, () => json({ id: 123, sha: 'abc', merged: true, commit: { sha: 'commit' }, content: { sha: 'content' } }))
  const file = { path: 'hello', start_line: 3, start_side: 'RIGHT', line: 6, side: 'RIGHT', body: 'review' }
  await invoke('add_review_to_pr', { ...pr, action: 'COMMENT', review: 'notes', file_comments: [file] })
  assert.deepEqual(calls[0].body, { event: 'COMMENT', body: 'notes', comments: [file] })
  await invoke('create_commit', { ...full, parent_sha: 'a', additional_parent_shas: ['b'], tree_sha: 'c', message: 'publish' })
  assert.deepEqual(calls[1].body, { parents: ['a', 'b'], tree: 'c', message: 'publish' })
  const updated = await invoke('update_file', { ...full, path: 'a', content: '中文', sha: 'old', message: 'update' })
  assert.equal(updated.content_sha, 'content')
  assert.equal(calls[2].body.content, Buffer.from('中文').toString('base64'))
  assert.equal(calls[2].body.sha, 'old')
  await invoke('merge_pull_request', { ...full, pr_number: 7, expected_head_sha: 'before', merge_method: 'squash' })
  assert.deepEqual(calls[3].body, { sha: 'before', merge_method: 'squash' })
})

test('a rejected branch lease never falls back to an unconditional ref update', async t => {
  const { invoke, calls } = await fixture(t, ({ path }) => path === '/graphql'
    ? json({ errors: [{ message: 'stale lease' }] }) : json({ node_id: 'R_x' }))
  await assert.rejects(invoke('update_ref', { ...full, branch_name: 'feat/work', sha: 'b'.repeat(40), expected_sha: 'a'.repeat(40), force: true }), /stale lease/)
  assert.equal(calls.length, 2)
  assert.match(calls[1].body.query, /updateRefs/)
  assert.deepEqual(calls[1].body.variables.input.refUpdates, [{ name: 'refs/heads/feat/work', afterOid: 'b'.repeat(40), beforeOid: 'a'.repeat(40), force: true }])
})

test('Actions log and artifact downloads strip authorization on a signed redirect and clean up on disconnect', async t => {
  const { invoke, bridge, calls } = await fixture(t, ({ url }) => url.hostname === 'api.github.com'
    ? Response.redirect('https://results.blob.core.windows.net/results/test')
    : new Response('job bytes'))
  assert.equal((await invoke('fetch_workflow_job_logs', { repo_full_name: repo, job_id: 2 })).content, 'job bytes')
  assert.equal(calls[0].redirect, 'manual')
  const result = await invoke('download_workflow_artifact', { repo_full_name: repo, artifact_id: 4, file_name: 'ci.zip' })
  const file = new URL(result.file_uri.download_url)
  assert.equal(file.protocol, 'file:')
  assert.equal(await readFile(file, 'utf8'), 'job bytes')
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600)
  await bridge.disconnect()
  await assert.rejects(stat(file), { code: 'ENOENT' })
})

test('API failures redact credentials, reject unsafe redirects and honor cancellation', async t => {
  const { invoke, calls } = await fixture(t, ({ path }) => path.endsWith('/logs') ? Response.redirect('https://example.test/leak')
    : Response.json({ message: 'denied ' + secret }, { status: 403 }))
  await assert.rejects(invoke('fetch_workflow_job_logs', { repo_full_name: repo, job_id: 1 }))
  await assert.rejects(invoke('get_pr_info', { ...full, pr_number: 5 }), e => e.message.includes('[REDACTED]') && !e.message.includes(secret))
  await assert.rejects(invoke('get_pr_info', { ...full, pr_number: 5 }, AbortSignal.abort()))
  assert.equal(calls.length, 2)
})

test('repo selectors, search filters and an empty commit query preserve GitHub search semantics', async t => {
  const { invoke, calls } = await fixture(t, ({ path }) => {
    if (path === '/repositories/12') return json({ full_name: 'octo/second' })
    if (path.endsWith('/commits')) return json([{ sha: 'recent' }])
    return json({ items: [{ title: 'Fix', html_url: 'https://github.com/octo/example/pull/1' }] })
  })
  const result = await invoke('search_prs', { query: 'fix', state: 'open', repository_id: [12], sort: 'best-match' })
  assert.equal(result.issues[0].display_title, 'Fix')
  assert.match(calls[1].query.q, /repo:octo\/second/)
  assert.match(calls[1].query.q, /is:pr/)
  assert.match(calls[1].query.q, /is:open/)
  assert.ok(!('sort' in calls[1].query))
  const recent = await invoke('search_commits', { query: '', ...full })
  assert.equal(recent.commits[0].sha, 'recent')
  assert.equal(calls.at(-1).path, '/repos/octo/example/commits')
  await assert.rejects(invoke('search_issues', { ...full, repository_id: 12, query: 'x' }))
  await assert.rejects(invoke('fetch_issue', { ...full, repository_id: 12, issue_number: 1 }))
})

test('streaming search stays within accessible repositories and returns a usable continuation', async t => {
  const { invoke } = await fixture(t, ({ path }) => {
    assert.equal(path, '/user/repos')
    return json(['app', 'other', 'apple'].map(name => ({ name, full_name: 'octo/' + name, owner: { login: 'octo' } })))
  })
  const args = { query: 'app', limit: 1 }
  const first = await invoke('search_installed_repositories_streaming', args)
  assert.equal(first.repositories[0].name, 'app')
  assert.ok(first.next_token)
  const second = await invoke('search_installed_repositories_streaming', { ...args, next_token: first.next_token })
  assert.equal(second.repositories[0].name, 'apple')
  assert.equal(second.next_token, '')
  await assert.rejects(invoke('search_installed_repositories_streaming', { ...args, next_token: '../../secrets' }))
})

test('Actions filters by commit and event, lists every job page and only retries failed jobs on request', async t => {
  const { invoke, calls } = await fixture(t, ({ path, query }) => {
    if (path.endsWith('rerun-failed-jobs')) return new Response(null, { status: 201 })
    if (path.endsWith('/runs')) return json({ workflow_runs: [{ id: 20 }] })
    return query.page === '2' ? json({ jobs: [{ id: 2 }] }) : json({ jobs: [{ id: 1 }] }, { link: '<https://example.invalid/>; rel="next"' })
  })
  const target = { repo_full_name: repo, run_id: 20 }
  await invoke('fetch_commit_workflow_runs', { repo_full_name: repo, event: 'push', commit_sha: 'abcd' })
  assert.equal(calls[0].query.head_sha, 'abcd')
  assert.equal(calls[0].query.event, 'push')
  assert.deepEqual((await invoke('fetch_workflow_run_jobs', target)).jobs, [{ id: 1 }, { id: 2 }])
  await invoke('rerun_failed_workflow_run_jobs', target)
  assert.equal(calls.at(-1).method, 'POST')
  assert.equal(calls.at(-1).path, '/repos/octo/example/actions/runs/20/rerun-failed-jobs')
})

test('attachment links require a matching source and never send credentials to signed image hosts', async t => {
  const { invoke, calls } = await fixture(t, ({ url }) => url.hostname === 'api.github.com' ? json({ body: 'unrelated' }) : new Response('image'))
  const url = 'https://github.com/user-attachments/assets/e64dad9c-7089-4b03-ac5e-67b6a2523446'
  await assert.rejects(invoke('download_user_content', { url }))
  await assert.rejects(invoke('download_user_content', { url, source_url: 'https://github.com/octo/example/issues/2#issuecomment-1' }))
  assert.equal(calls.length, 1)
  assert.equal(calls[0].path, '/repos/octo/example/issues/comments/1')
  const image = await invoke('download_user_content', { url: 'https://private-user-images.githubusercontent.com/1/image.png' })
  assert.equal(image.content, 'aW1hZ2U=')
})

test('thread queries paginate replies and preserve resolution IDs for mutation', async t => {
  const { invoke } = await fixture(t, ({ body }) => {
    const end = { hasNextPage: false }
    if (body.query.includes('mutation')) return json({ data: { resolveReviewThread: { thread: { id: body.variables.id, isResolved: true } } } })
    if (body.variables.after) return json({ data: { node: { comments: { nodes: [{ id: 'b' }], pageInfo: end } } } })
    const node = { id: 'T1', comments: { nodes: [{ id: 'a' }], pageInfo: { hasNextPage: true, endCursor: 'next' } } }
    return json({ data: { repository: { pullRequest: { reviewThreads: { nodes: [node], pageInfo: end } } } } })
  })
  const { review_threads } = await invoke('list_pull_request_review_threads', pr)
  assert.deepEqual(review_threads[0].comments.map(c => c.id), ['a', 'b'])
  const result = await invoke('resolve_review_thread', { thread_id: review_threads[0].id })
  assert.deepEqual(result.review_thread, { id: 'T1', isResolved: true })
})


test('each GitHub write dispatches one mutation to the intended endpoint without a second attempt', async t => {
  const trace = []
  const { invoke } = await fixture(t, ({ path, body, method }) => {
    const result = { number: 7, title: 'subject', html_url: 'https://github.com/octo/example/pull/7', node_id: 'N', id: 2, sha: 'blob', commit: { sha: 'commit' }, merged: true }
    if (method !== 'GET') trace.push([method, path, body])
    if (path === '/graphql') {
      const field = body.query.match(/\{\s*(\w+)\(/)?.[1]
      return json({ data: { [field]: { pullRequest: { isDraft: field === 'convertPullRequestToDraft' }, thread: { id: 'T' }, pullRequestReview: { id: 'R' } } } })
    }
    return json(result)
  })
  const issue = { ...full, issue_number: 7 }
  const pull = { ...full, pr_number: 7 }
  const comment = { repo_full_name: repo, comment_id: 4 }
  const reviewers = { ...pull, reviewers: ['octo'] }
  const file = { ...full, path: 'dir/a b', message: 'change' }
  const cases = [
    ['add_comment_to_issue', { ...pr, comment: 'hello' }, 'POST', '/issues/7/comments'],
    ['add_issue_assignees', { ...issue, assignees: ['octo'] }, 'POST', '/issues/7/assignees'],
    ['remove_issue_assignees', { ...issue, assignees: ['octo'] }, 'DELETE', '/issues/7/assignees'],
    ['add_issue_labels', { ...issue, labels: ['fix'] }, 'POST', '/issues/7/labels'],
    ['remove_issue_label', { ...issue, label: 'a/b' }, 'DELETE', '/issues/7/labels/a%2Fb'],
    ['add_reaction_to_pr', { ...pr, reaction: 'eyes' }, 'POST', '/issues/7/reactions'],
    ['remove_reaction_from_pr', { ...pr, reaction_id: 9 }, 'DELETE', '/issues/7/reactions/9'],
    ['add_reaction_to_issue_comment', { ...comment, reaction: 'heart' }, 'POST', '/issues/comments/4/reactions'],
    ['remove_reaction_from_issue_comment', { ...comment, reaction_id: 9 }, 'DELETE', '/issues/comments/4/reactions/9'],
    ['add_reaction_to_pr_review_comment', { ...comment, reaction: '+1' }, 'POST', '/pulls/comments/4/reactions'],
    ['remove_reaction_from_pr_review_comment', { ...comment, reaction_id: 9 }, 'DELETE', '/pulls/comments/4/reactions/9'],
    ['add_review_to_pr', { ...pr, action: 'APPROVE' }, 'POST', '/pulls/7/reviews'],
    ['create_blob', { ...full, content: '' }, 'POST', '/git/blobs'],
    ['create_tree', { ...full, tree_elements: [{ path: 'a', mode: '100644', type: 'blob', sha: 'b' }] }, 'POST', '/git/trees'],
    ['create_commit', { ...full, tree_sha: 'a', parent_sha: 'b', message: 'create' }, 'POST', '/git/commits'],
    ['create_branch', { ...full, branch_name: 'test', base_ref: 'main' }, 'POST', '/git/refs'],
    ['update_ref', { ...full, branch_name: 'feat/x', sha: 'c' }, 'PATCH', '/git/refs/heads/feat/x'],
    ['create_file', { ...file, content: '' }, 'PUT', '/contents/dir/a%20b'],
    ['update_file', { ...file, content: 'new', sha: 'old' }, 'PUT', '/contents/dir/a%20b'],
    ['delete_file', { ...file, sha: 'old' }, 'DELETE', '/contents/dir/a%20b'],
    ['create_issue', { ...full, title: 'bug' }, 'POST', '/issues'],
    ['update_issue', { ...issue, state: 'closed' }, 'PATCH', '/issues/7'],
    ['update_issue_comment', { ...comment, comment: 'updated' }, 'PATCH', '/issues/comments/4'],
    ['update_review_comment', { ...comment, comment: 'updated' }, 'PATCH', '/pulls/comments/4'],
    ['lock_issue_conversation', { ...issue, lock_reason: 'resolved' }, 'PUT', '/issues/7/lock'],
    ['unlock_issue_conversation', issue, 'DELETE', '/issues/7/lock'],
    ['create_pull_request', { ...full, title: 'fix', head_branch: 'test', base_branch: 'main' }, 'POST', '/pulls'],
    ['update_pull_request', { ...pull, title: 'fixed' }, 'PATCH', '/pulls/7'],
    ['label_pr', { ...pull, label: 'fix' }, 'POST', '/issues/7/labels'],
    ['reply_to_review_comment', { ...pr, comment_id: 4, comment: 'fixed' }, 'POST', '/pulls/7/comments/4/replies'],
    ['request_pull_request_reviewers', reviewers, 'POST', '/pulls/7/requested_reviewers'],
    ['remove_pull_request_reviewers', reviewers, 'DELETE', '/pulls/7/requested_reviewers'],
    ['merge_pull_request', pull, 'PUT', '/pulls/7/merge'],
    ['rerun_failed_workflow_run_jobs', { repo_full_name: repo, run_id: 3 }, 'POST', '/actions/runs/3/rerun-failed-jobs'],
    ['rerun_workflow_job', { repo_full_name: repo, job_id: 3 }, 'POST', '/actions/jobs/3/rerun'],
    ['convert_pull_request_to_draft', pull, 'POST', '/graphql', 'convertPullRequestToDraft'],
    ['mark_pull_request_ready_for_review', pull, 'POST', '/graphql', 'markPullRequestReadyForReview'],
    ['dismiss_pull_request_review', { review_id: 'R', message: 'fixed' }, 'POST', '/graphql', 'dismissPullRequestReview'],
    ['enable_auto_merge', pull, 'POST', '/graphql', 'enablePullRequestAutoMerge'],
    ['resolve_review_thread', { thread_id: 'T' }, 'POST', '/graphql', 'resolveReviewThread'],
    ['unresolve_review_thread', { thread_id: 'T' }, 'POST', '/graphql', 'unresolveReviewThread'],
  ]
  assert.equal(new Set(cases.map(([name]) => name)).size, 41)
  for (const [name, args, method, path, mutation] of cases) {
    trace.length = 0
    const result = await invoke(name, args)
    assert.ok(result, name)
    assert.deepEqual(trace.map(([m, p]) => [m, p]), [[method, mutation ? path : '/repos/octo/example' + path]], name)
    if (mutation) assert.ok(trace[0][2].query.includes(mutation + '('), name)
  }
})

test('optional nulls are accepted without clearing GitHub fields or losing binary content', async t => {
  const { invoke, calls } = await fixture(t, ({ headers }) => headers.get('accept').includes('raw')
    ? new Response(Buffer.from([0xff, 0, 0xfe])) : json({ type: 'file', encoding: 'none', sha: 'binary' }))
  const file = await invoke('fetch_file', { ...full, ref: null, path: 'binary', encoding: 'base64', start_line: null, end_line: null })
  assert.equal(file.content, '/wD+')
  assert.equal(calls[0].query.ref, undefined)
})

test('no tool is visible while a connection is pending persistence, even if storage fails', async t => {
  const started = Promise.withResolvers()
  const saved = Promise.withResolvers()
  const store = { current: {}, async patch() { started.resolve(); await saved.promise } }
  const pending = fixture(t, undefined, { store })
  await started.promise
  // Inspect the real registered tools during the next save.
  saved.resolve()
  const { bridge, tools } = await pending
  const again = Promise.withResolvers()
  const failed = Promise.withResolvers()
  store.patch = async () => { again.resolve(); await failed.promise; throw new Error('storage is locked') }
  const retry = bridge.connect({ source: 'token', token: secret })
  await again.promise
  const count = tools.size
  failed.resolve()
  assert.equal((await retry).status, 'error')
  assert.equal(tools.size, 0)
  assert.equal(count, 0)
})


test('read-only lists distinguish app installations, accessible repositories, users, labels and reactions', async t => {
  const account = { login: 'octo', id: 2 }
  const items = ['archived', 'example'].map(name => ({ name, archived: name === 'archived', full_name: 'octo/' + name, owner: account }))
  const { invoke } = await fixture(t, ({ path, query, method }) => {
    assert.equal(method, 'GET')
    switch (path) {
      case '/user/orgs': return json([account])
      case '/user/memberships/orgs': return json([{ organization: account, role: 'admin' }])
      case '/user/installations': return json({ installations: [{ id: 9, account }] })
      case '/user/installations/9/repositories': return json({ repositories: items })
      case '/user/repos': return json(query.affiliation === 'owner' ? items.slice(0, 1) : items)
      case '/issues': return json([{ number: 1 }])
      case '/repos/octo/example/issues/comments/4/reactions': return json([{ id: 8 }])
      case '/repos/octo/example/pulls/comments/4/reactions': return json([{ id: 7 }])
      default: assert.fail(path)
    }
  }, { readOnly: true })
  assert.deepEqual((await invoke('list_user_orgs')).orgs, ['octo'])
  assert.deepEqual((await invoke('list_user_org_memberships')).orgs, ['octo'])
  assert.deepEqual((await invoke('list_installed_accounts')).accounts, [account])
  assert.equal((await invoke('list_installations', { manageable_only: true })).installations[0].id, 9)
  assert.equal((await invoke('list_repositories', { page_offset: 1, page_size: 1 })).repositories[0].name, 'example')
  assert.equal((await invoke('list_repositories_by_affiliation', { affiliation: 'owner' })).repositories.length, 1)
  assert.equal((await invoke('list_repositories_by_installation', { installation_id: 9 })).repositories.length, 2)
  const search = await invoke('search_installed_repositories_v2', { query: 'octo', installation_ids: ['9'], owner_prefix: 'oc', include_archived: false })
  assert.deepEqual(search.repositories.map(r => r.name), ['example'])
  assert.equal((await invoke('list_recent_issues')).issues[0].number, 1)
  const comment = { repo_full_name: repo, comment_id: 4 }
  assert.equal((await invoke('get_issue_comment_reactions', comment)).reactions[0].id, 8)
  assert.equal((await invoke('get_pr_review_comment_reactions', comment)).reactions[0].id, 7)
})

test('only a GitHub CLI connection retries a failed GitHub GET, never a write or an authorization refusal', async t => {
  const { Api, Downloads } = await import('../lib/connector/api.js')
  const child = (await import('node:child_process')).default
  const cli = t.mock.method(child, 'execFile', (exe, args, options, done) => {
    assert.equal(exe, 'gh')
    assert.ok(args.includes('/repos/octo/example'))
    assert.ok(args.includes('GET'))
    assert.ok(!args.join(' ').includes(secret))
    assert.equal(options.env.GH_TOKEN, secret)
    done(null, Buffer.from('HTTP/2.0 200 OK\r\nContent-Type: application/json\r\n\r\n{"full_name":"octo/example"}'), Buffer.from(''))
  })
  const signal = new AbortController().signal
  const api = new Api(secret, signal, new Downloads(), true)
  const standard = new Api(secret, signal, new Downloads())
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  globalThis.fetch = async () => { throw new TypeError('fetch failed') }
  await assert.rejects(standard.json('/repos/octo/example'))
  await assert.rejects(api.json('/repos/octo/example/issues', { method: 'POST', body: { title: 'test' } }))
  assert.equal((await api.json('/repos/octo/example')).full_name, repo)
  globalThis.fetch = async () => new Response(null, { status: 403 })
  await assert.rejects(api.json('/repos/octo/example'), /403/)
  assert.equal(cli.mock.callCount(), 1)
})

test('recent PRs support merged state and omit optional detail fetches', async t => {
  const { invoke, calls } = await fixture(t, ({ path }) => path === '/search/issues'
    ? json({ items: [{ number: 7 }] }) : json({ number: 7, title: 'Done', merged: true, html_url: 'https://github.com/octo/example/pull/7' }))
  const result = await invoke('get_users_recent_prs_in_repo', { ...full, state: 'merged' })
  assert.match(calls[0].query.q, /author:@me/)
  assert.match(calls[0].query.q, /is:merged/)
  assert.equal(result.pull_requests[0].merged, true)
  assert.equal(result.pull_requests[0].mergeable, null)
  assert.equal(calls.length, 2)
})

test('raw refs, branch names with slashes and UTF-8 paths resolve against the correct contents ref', async t => {
  const { invoke, calls } = await fixture(t, ({ query }) => {
    if (query.ref !== 'feat/docs') return Response.json({ message: 'Not found' }, { status: 404 })
    return json({ type: 'file', sha: 'abc', content: Buffer.from('一\n二').toString('base64'), encoding: 'base64' })
  })
  const item = await invoke('fetch', { url: 'https://raw.githubusercontent.com/octo/example/refs/heads/feat/docs/中文.md#L2' })
  assert.equal(item.content, '二')
  assert.equal(calls.at(-1).path, '/repos/octo/example/contents/%E4%B8%AD%E6%96%87.md')
  assert.equal(calls.at(-1).query.ref, 'feat/docs')
})

test('an explicit custom MCP configuration cannot send its credentials to the built-in connector', () => {
  assert.throws(() => new GithubBridge({}, { ...Config({}), url: 'https://host.example/mcp', toolMode: 'codex' }), /default GitHub/)
  assert.throws(() => new GithubBridge({}, { ...Config({}), toolsets: 'repos', toolMode: 'codex' }), /default GitHub/)
  assert.equal(new GithubBridge({}, { ...Config({}), toolMode: 'mcp' }).snapshot().toolMode, 'mcp')
})
