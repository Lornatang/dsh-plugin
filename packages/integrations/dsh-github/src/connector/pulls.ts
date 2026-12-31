import { type Api, type Row, github, repository } from './api.js'
import { opt, bool, display, full, id, limit, ok, pr, pull, read, state, str, write, z } from './tools.js'

type Pull = Row & {
  number: number; title: string; html_url: string; base?: { ref: string; sha: string }
  mergeable?: boolean | null
  head?: { ref: string; sha: string; repo?: { id: number; full_name: string } }
}
type Connection<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string } }
type Thread = Row & { id: string; comments: Connection<Row> }
const method = opt(z.enum(['merge', 'squash', 'rebase']))
const fileComment = z.strictObject({
  body: str, path: str, position: opt(id), line: opt(id), side: opt(str), start_line: opt(id), start_side: opt(str),
})
const path = (repo: string, number: number) => repository(repo) + '/pulls/' + number
const link = (repo: string, number: number) => display(repo + '#' + number, github + '/' + repo + '/pull/' + number)
const info = (api: Api, repo: string, number: number) => api.json<Pull>(path(repo, number))

function snapshot(data: Pull) {
  const { base, head } = data
  return { ...display(data.title, data.html_url), number: data.number, body: data.body, state: data.state, draft: !!data.draft,
    merged: !!data.merged, mergeable: data.mergeable ?? null, merge_commit_sha: data.merge_commit_sha,
    base: base?.ref, base_sha: base?.sha, head: head?.ref, head_sha: head?.sha, head_repo_id: head?.repo?.id, head_repo_full_name: head?.repo?.full_name,
    user: data.user, requested_reviewers: data.requested_reviewers, requested_team_reviewers: data.requested_teams,
    created_at: data.created_at, updated_at: data.updated_at, merged_at: data.merged_at, closed_at: data.closed_at,
    additions: data.additions, deletions: data.deletions, commits: data.commits, changed_files: data.changed_files, diff: null, comments: null }
}

async function timeline(api: Api, repo: string, number: number) {
  const root = path(repo, number)
  const comments: Row[] = []
  for (const [endpoint, type] of [[repository(repo) + '/issues/' + number + '/comments', 'issue_comment'],
    [root + '/comments', 'review_comment'], [root + '/reviews', 'review']] as const) {
    for (const item of await api.list(endpoint)) {
      comments.push({ ...item, type, url: item.html_url ?? item.url, created_at: item.created_at ?? item.submitted_at })
    }
  }
  return comments.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
}

async function details(api: Api, repo: string, number: number, withDiff: boolean, withComments: boolean) {
  const data = snapshot(await info(api, repo, number))
  const diff = withDiff ? await api.text(path(repo, number), 'application/vnd.github.diff') : null
  const comments = withComments ? await timeline(api, repo, number) : null
  return { ...data, diff, comments }
}

const files = (api: Api, a: { repo_full_name: string; pr_number: number }) =>
  api.list<{ filename: string; patch?: string }>(path(a.repo_full_name, a.pr_number) + '/files')

const commentFields = 'nodes { id databaseId body url author { login } createdAt updatedAt path line originalLine diffHunk replyTo { id } } pageInfo { hasNextPage endCursor }'
async function reviewThreads(api: Api, repo: string, number: number) {
  repository(repo)
  const [owner, name] = repo.split('/')
  const threads: Row[] = []
  let after: string | undefined
  do {
    const data = await api.graphql<{ repository: { pullRequest: { reviewThreads: Connection<Thread> } } }>(
      'query($owner:String!,$name:String!,$number:Int!,$after:String){ repository(owner:$owner,name:$name){ pullRequest(number:$number){' +
      ' reviewThreads(first:50,after:$after){ nodes { id path line startLine isResolved isOutdated resolvedBy { login } comments(first:50){ ' +
      commentFields + ' } } pageInfo { hasNextPage endCursor } } } } }', { owner, name, number, after })
    const page: Connection<Thread> = data.repository.pullRequest.reviewThreads
    for (const thread of page.nodes) {
      const comments = [...thread.comments.nodes]
      let cursor = thread.comments.pageInfo
      while (cursor.hasNextPage) {
        const next = await api.graphql<{ node: { comments: Connection<Row> } }>(
          'query($id:ID!,$after:String!){ node(id:$id){ ... on PullRequestReviewThread { comments(first:100,after:$after){ ' + commentFields + ' } } } }',
          { id: thread.id, after: cursor.endCursor })
        comments.push(...next.node.comments.nodes)
        cursor = next.node.comments.pageInfo
      }
      threads.push({ ...thread, comments })
    }
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : undefined
  } while (after)
  return { review_threads: threads }
}

function resolution(resolve: boolean) {
  const field = resolve ? 'resolveReviewThread' : 'unresolveReviewThread'
  return write(resolve ? 'resolve_review_thread' : 'unresolve_review_thread',
    (resolve ? 'Resolve' : 'Reopen') + ' a review thread by GraphQL thread ID.', { thread_id: str }, async (api, a) => {
      const data = await api.graphql<Record<string, { thread: Row }>>(
        'mutation($id:ID!){ ' + field + '(input:{threadId:$id}) { thread { id isResolved path line } } }', { id: a.thread_id })
      return { review_thread: data[field]!.thread }
    })
}

function changeDraft(draft: boolean) {
  const field = draft ? 'convertPullRequestToDraft' : 'markPullRequestReadyForReview'
  return write(draft ? 'convert_pull_request_to_draft' : 'mark_pull_request_ready_for_review',
    draft ? 'Convert an existing PR into a draft.' : 'Mark a draft PR ready for review.', pull, async (api, a) => {
      const data = await info(api, a.repository_full_name, a.pr_number)
      const result = await api.graphql<Record<string, { pullRequest: { isDraft: boolean } }>>(
        'mutation($id:ID!){ ' + field + '(input:{pullRequestId:$id}){ pullRequest { isDraft } } }', { id: data.node_id })
      return snapshot({ ...data, draft: result[field]!.pullRequest.isDraft })
    })
}

function reviewers(remove: boolean) {
  return write(remove ? 'remove_pull_request_reviewers' : 'request_pull_request_reviewers',
    (remove ? 'Remove' : 'Request') + ' reviewers by user login or team slug.', { ...pull, reviewers: opt(z.array(str)), team_reviewers: opt(z.array(str)) },
    async (api, a) => {
      if (!a.reviewers?.length && !a.team_reviewers?.length) throw new Error('Specify reviewers or team_reviewers')
      return snapshot(await api.json<Pull>(path(a.repository_full_name, a.pr_number) + '/requested_reviewers',
        { method: remove ? 'DELETE' : 'POST', body: { reviewers: a.reviewers, team_reviewers: a.team_reviewers } }))
    })
}

export const pulls = [
  read('get_pr_info', 'Read PR metadata, reviewers, head SHA and merge state without a diff.', pull, async (api, a) =>
    snapshot(await info(api, a.repository_full_name, a.pr_number))),
  read('fetch_pr', 'Fetch the PR, diff and discussion together. Prefer get_pr_info or fetch_pr_file_patch for large PRs.', pr, async (api, a) => {
    const data = await details(api, a.repo_full_name, a.pr_number, true, true)
    return { ...display(data.title, data.url), pull_request: data, diff: data.diff, comments: data.comments }
  }),
  read('get_pr_diff', 'Get raw unified diff or patch text.', { ...pr, format: z.enum(['diff', 'patch']).optional() }, async (api, a) =>
    ({ diff: await api.text(path(a.repo_full_name, a.pr_number), 'application/vnd.github.' + (a.format ?? 'diff')) })),
  read('list_pr_changed_filenames', 'List changed PR paths across pages.', pr, async (api, a) => ({ filenames: (await files(api, a)).map(f => f.filename) })),
  read('fetch_pr_patch', 'Read per-file patches across all pages of a PR.', pr, async (api, a) => ({
    ...link(a.repo_full_name, a.pr_number), patches: (await files(api, a)).map(({ filename, patch }) => ({ filename, patch })),
  })),
  read('fetch_pr_file_patch', 'Read the patch for one changed PR path.', { ...pr, path: str }, async (api, a) =>
    ({ patch: (await files(api, a)).find(f => f.filename === a.path)?.patch ?? null })),
  read('fetch_pr_comments', 'Read general comments, inline review comments and reviews in chronological order.', pr, async (api, a) =>
    ({ ...link(a.repo_full_name, a.pr_number), comments: await timeline(api, a.repo_full_name, a.pr_number) })),
  read('list_pull_request_reviews', 'Read all submitted PR reviews, including state and GraphQL node_id.', pr, async (api, a) =>
    ({ reviews: await api.list(path(a.repo_full_name, a.pr_number) + '/reviews') })),
  read('list_pull_request_review_threads', 'Read threaded inline feedback with thread IDs, replies, locations, outdated and resolved flags.', pr,
    (api, a) => reviewThreads(api, a.repo_full_name, a.pr_number)),
  read('get_users_recent_prs_in_repo', 'List recent PRs authored by the connected user, optionally including diffs or comments.',
    { ...full, include_comments: bool, include_diff: bool, limit, state: str.optional().describe('open, closed, merged, unmerged or all') }, async (api, a) => {
      repository(a.repository_full_name)
      if (a.state && !['open', 'closed', 'merged', 'unmerged', 'all'].includes(a.state)) throw new Error('Unsupported pull request state')
      const q = 'is:pr author:@me repo:' + a.repository_full_name + (a.state && a.state !== 'all' ? ' is:' + a.state : '')
      const items = await api.list<{ number: number }>('/search/issues', { q, sort: 'updated', order: 'desc' }, 'items', a.limit ?? 10)
      const pull_requests = []
      for (const item of items) pull_requests.push(await details(api, a.repository_full_name, item.number, !!a.include_diff, !!a.include_comments))
      return { pull_requests }
    }),
  write('create_pull_request', 'Open a PR from head to base. Supply a title or existing issue. Set draft to open for early feedback.',
    { ...full, title: opt(str), issue: opt(id), head: opt(str), base: opt(str), head_branch: opt(str), base_branch: opt(str),
      body: opt(z.string()), draft: bool, maintainer_can_modify: opt(z.boolean()), head_repo: opt(str) }, async (api, a) => {
      const { repository_full_name, base_branch, head_branch, ...body } = a
      if ((body.base && base_branch && body.base !== base_branch) || (body.head && head_branch && body.head !== head_branch)) throw new Error('Conflicting branch names')
      body.head ??= head_branch
      body.base ??= base_branch
      if (!body.head || !body.base || !(body.title || body.issue)) throw new Error('Provide head, base and a title or issue')
      return snapshot(await api.json<Pull>(repository(repository_full_name) + '/pulls', { method: 'POST', body }))
    }),
  write('update_pull_request', 'Edit PR title, body, base branch, state or maintainer permissions.',
    { ...pull, title: opt(str), body: opt(z.string()), base_branch: opt(str), state, maintainer_can_modify: opt(z.boolean()) },
    async (api, { repository_full_name, pr_number, base_branch, ...body }) =>
      snapshot(await api.json<Pull>(path(repository_full_name, pr_number), { method: 'PATCH', body: { ...body, base: base_branch } }))),
  write('label_pr', 'Add one label to a pull request.', { ...pull, label: str }, async (api, a) => {
    await api.json(repository(a.repository_full_name) + '/issues/' + a.pr_number + '/labels', { method: 'POST', body: { labels: [a.label] } })
    return ok
  }),
  write('add_review_to_pr', 'Submit a review with optional inline or multi-line comments. Include review text for COMMENT or REQUEST_CHANGES.',
    { ...pr, action: z.enum(['APPROVE', 'COMMENT', 'REQUEST_CHANGES']), review: opt(str), commit_id: opt(str), file_comments: opt(z.array(fileComment)) },
    async (api, a) => {
      if (a.action !== 'APPROVE' && !a.review?.trim()) throw new Error('Review text is required')
      const review = await api.json(path(a.repo_full_name, a.pr_number) + '/reviews',
        { method: 'POST', body: { event: a.action, body: a.review, comments: a.file_comments, commit_id: a.commit_id } })
      return { ...ok, review_id: review.node_id ?? review.id }
    }),
  write('reply_to_review_comment', 'Reply to an inline review using its numeric comment ID.', { ...pr, comment_id: id, comment: str }, async (api, a) => {
    const { id } = await api.json(path(a.repo_full_name, a.pr_number) + '/comments/' + a.comment_id + '/replies', { method: 'POST', body: { body: a.comment } })
    return { id }
  }),
  write('dismiss_pull_request_review', 'Dismiss a review by GraphQL node ID with a reason.', { review_id: str, message: str }, async (api, a) => {
    const data = await api.graphql<{ dismissPullRequestReview: { pullRequestReview: Row } }>(
      'mutation($input:DismissPullRequestReviewInput!){dismissPullRequestReview(input:$input){pullRequestReview{id state body url}}}',
      { input: { pullRequestReviewId: a.review_id, message: a.message } })
    return { review: data.dismissPullRequestReview.pullRequestReview }
  }),
  reviewers(false), reviewers(true), resolution(false), resolution(true), changeDraft(false), changeDraft(true),
  write('enable_auto_merge', 'Enable automatic merge after the required checks pass.', { ...pull, merge_method: method }, async (api, a) => {
    const { node_id } = await info(api, a.repository_full_name, a.pr_number)
    await api.graphql('mutation($input:EnablePullRequestAutoMergeInput!){enablePullRequestAutoMerge(input:$input){pullRequest{id}}}',
      { input: { pullRequestId: node_id, mergeMethod: a.merge_method?.toUpperCase() } })
    return ok
  }),
  write('merge_pull_request', 'Merge a PR using the expected head SHA to guard against a changed head.',
    { ...pull, expected_head_sha: opt(str), merge_method: method, commit_message: opt(str), commit_title: opt(str) },
    async (api, { repository_full_name, pr_number, expected_head_sha, ...body }) =>
      api.json(path(repository_full_name, pr_number) + '/merge', { method: 'PUT', body: { ...body, sha: expected_head_sha } })),
]
