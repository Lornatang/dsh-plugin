import { type Api, type Row, part, repository } from './api.js'
import { opt, display, full, id, issueLink, limit, ok, page, pr, read, selected, selector, short, state, str, write, z } from './tools.js'

const issue = { ...full, issue_number: id }
const fields = { body: opt(z.string()), labels: opt(z.array(str)), assignees: opt(z.array(str)), milestone: opt(id) }
const comment = { ...short, comment_id: id }
const issuePath = (a: { repository_full_name: string; issue_number: number }) => repository(a.repository_full_name) + '/issues/' + a.issue_number

function wrap(issue: Row) {
  return { ...display(String(issue.title), String(issue.html_url)), issue }
}
function editComment(review: boolean) {
  return async (api: Api, a: { repo_full_name: string; comment_id: number; comment: string }) => {
    const path = repository(a.repo_full_name) + (review ? '/pulls' : '/issues') + '/comments/' + a.comment_id
    const { id } = await api.json(path, { method: 'PATCH', body: { body: a.comment } })
    return { id }
  }
}
function assignees(remove: boolean) {
  return write((remove ? 'remove' : 'add') + '_issue_assignees', (remove ? 'Remove' : 'Add') + ' issue assignees by login.',
    { ...issue, assignees: z.array(str).min(1) }, async (api, a) =>
      wrap(await api.json(issuePath(a) + '/assignees', { method: remove ? 'DELETE' : 'POST', body: { assignees: a.assignees } })))
}

function reactions(kind: 'pr' | 'issue_comment' | 'pr_review_comment') {
  const target = kind.replaceAll('_', ' ')
  const keys = kind === 'pr' ? pr : comment
  const root = (a: { repo_full_name: string; pr_number?: number; comment_id?: number }) => {
    const target = kind === 'pr' ? '/issues/' + a.pr_number
      : (kind === 'issue_comment' ? '/issues' : '/pulls') + '/comments/' + a.comment_id
    return repository(a.repo_full_name) + target + '/reactions'
  }
  return [
    read('get_' + kind + '_reactions', 'List reactions on a ' + target + '.', { ...keys, ...page }, async (api, a) =>
      ({ reactions: await api.json(root(a), { query: { page: a.page, per_page: a.per_page } }) })),
    write('add_reaction_to_' + kind, 'React to a ' + target + ' with +1, -1, laugh, confused, heart, hooray, rocket or eyes.',
      { ...keys, reaction: str }, async (api, a) => api.json(root(a), { method: 'POST', body: { content: a.reaction } })),
    write('remove_reaction_from_' + kind, 'Remove a reaction by ID from a ' + target + '.', { ...keys, reaction_id: id }, async (api, a) => {
      await api.json(root(a) + '/' + a.reaction_id, { method: 'DELETE' })
      return ok
    }),
  ]
}

export const issues = [
  read('fetch_issue', 'Read an issue by number and repository name, ID or URL.', { ...selector, issue_number: id }, async (api, a) =>
    wrap(await api.json(selected(a) + '/issues/' + a.issue_number))),
  read('fetch_issue_comments', 'Read the entire issue conversation.', { ...short, issue_number: id }, async (api, a) => ({
    ...issueLink(a.repo_full_name, a.issue_number), comments: await api.list(repository(a.repo_full_name) + '/issues/' + a.issue_number + '/comments'),
  })),
  read('list_recent_issues', 'List the most recently updated issues visible to the connected user.', { top_k: limit }, async (api, a) =>
    ({ issues: await api.list('/issues', { filter: 'all', state: 'all', sort: 'updated', direction: 'desc' }, undefined, a.top_k ?? 20) })),
  write('create_issue', 'Create a GitHub issue with optional labels, milestone and assignees.', { ...full, title: str, ...fields },
    async (api, { repository_full_name, ...body }) => wrap(await api.json(repository(repository_full_name) + '/issues', { method: 'POST', body }))),
  write('update_issue', 'Edit fields, close or reopen an issue. Provided labels and assignees replace the existing lists.',
    { ...issue, ...fields, title: opt(str), state, state_reason: opt(z.enum(['completed', 'not_planned', 'duplicate', 'reopened'])) },
    async (api, { repository_full_name, issue_number, ...body }) =>
      wrap(await api.json(issuePath({ repository_full_name, issue_number }), { method: 'PATCH', body }))),
  assignees(false), assignees(true),
  write('add_issue_labels', 'Append labels to an issue.', { ...issue, labels: z.array(str).min(1) }, async (api, a) => {
    const path = issuePath(a)
    await api.json(path + '/labels', { method: 'POST', body: { labels: a.labels } })
    return wrap(await api.json(path))
  }),
  write('remove_issue_label', 'Remove a single issue label.', { ...issue, label: str }, async (api, a) => {
    const path = issuePath(a)
    await api.json(path + '/labels/' + part(a.label), { method: 'DELETE' })
    return wrap(await api.json(path))
  }),
  write('lock_issue_conversation', 'Lock an issue conversation.', { ...issue, lock_reason: opt(z.enum(['off-topic', 'too heated', 'resolved', 'spam'])) },
    async (api, a) => {
      await api.json(issuePath(a) + '/lock', { method: 'PUT', body: { lock_reason: a.lock_reason } })
      return ok
    }),
  write('unlock_issue_conversation', 'Unlock an issue conversation.', issue, async (api, a) => {
    await api.json(issuePath(a) + '/lock', { method: 'DELETE' })
    return ok
  }),
  write('add_comment_to_issue', 'Post a general issue or PR comment. Pass the issue or PR number as pr_number.', { ...pr, comment: str }, async (api, a) => {
    const { id } = await api.json(repository(a.repo_full_name) + '/issues/' + a.pr_number + '/comments', { method: 'POST', body: { body: a.comment } })
    return { id }
  }),
  write('update_issue_comment', 'Edit a general PR or issue comment by its numeric ID.', { ...comment, comment: str }, editComment(false)),
  write('update_review_comment', 'Edit a PR inline review comment by its numeric ID.', { ...comment, comment: str }, editComment(true)),
  ...reactions('pr'), ...reactions('issue_comment'), ...reactions('pr_review_comment'),
]
