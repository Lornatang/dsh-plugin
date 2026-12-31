import { type Api, type Row, type Query, GithubError, repository } from './api.js'
import { opt, bool, display, fromUrl, id, limit, read, repoName, state, str, z } from './tools.js'

type Repository = Row & { full_name: string; html_url: string; archived?: boolean; owner: { login: string } }
type User = { id: number; login: string; name?: string; email?: string; avatar_url?: string }
type Selectors = { repository_full_name?: string | string[]; repository_url?: string | string[]; repository_id?: number | number[] }
const selector = {
  repository_full_name: opt(z.union([repoName, z.array(repoName)])),
  repository_id: opt(z.union([id, z.array(id)])),
  repository_url: opt(z.union([str, z.array(str)])),
}
const terms = { ...selector, query: z.string(), order: opt(z.enum(['desc', 'asc'])), topn: limit }
const issueTerms = { ...terms, sort: opt(z.enum(['best-match', 'created', 'updated', 'comments', 'reactions', 'interactions'])) }
const org = opt(str)
const window = { page_offset: z.int().nonnegative().optional(), page_size: limit }
const asArray = <T>(v: T | T[] | undefined): T[] => v === undefined ? [] : Array.isArray(v) ? v : [v]

async function selected(api: Api, args: Selectors): Promise<string[]> {
  const names = asArray(args.repository_full_name)
  const urls = asArray(args.repository_url)
  const ids = asArray(args.repository_id)
  if ([names, urls, ids].filter(list => list.length).length > 1) throw new Error('Use only one repository selector')
  const repos = [...names, ...urls.map(fromUrl)]
  for (const id of ids) repos.push((await api.json<Repository>('/repositories/' + id)).full_name)
  for (const repo of repos) repository(repo)
  return repos
}

function scoped(query: string, repos: string[], org?: string) {
  return [query, ...repos.map(repo => 'repo:' + repo), ...(!repos.length && org ? ['org:' + org] : [])].filter(Boolean).join(' ')
}
function result(repo: Repository) {
  return { ...repo, ...display(repo.full_name, repo.html_url), repository_full_name: repo.full_name, master_branch: repo.default_branch }
}
function findIssues(kind: 'pr' | 'issue') {
  return async (api: Api, a: Selectors & { query: string; state?: string; org?: string; sort?: string; order?: string; topn?: number }) => {
    const names = await selected(api, a)
    const query = [a.query, 'is:' + kind, a.state && a.state !== 'all' ? 'is:' + a.state : ''].filter(Boolean).join(' ')
    const q = scoped(query, names, a.org)
    const items = await api.list<{ title: string; html_url: string }>('/search/issues',
      { q, order: a.order, sort: a.sort === 'best-match' ? undefined : a.sort }, 'items', a.topn ?? 10)
    return { issues: items.map(item => ({ ...item, ...display(item.title, item.html_url) })) }
  }
}

async function visible(api: Api, options: { owner?: string; page_offset?: number; page_size?: number }, query: Query = {}, installation?: number) {
  const start = options.page_offset ?? 0
  const end = start + (options.page_size ?? 30)
  const list = await api.list<Repository>(installation ? '/user/installations/' + installation + '/repositories' : '/user/repos', query,
    installation ? 'repositories' : undefined, options.owner ? Infinity : end)
  return { repositories: list.filter(repo => !options.owner || repo.owner.login.toLowerCase() === options.owner.toLowerCase()).slice(start, end).map(result) }
}

async function installations(api: Api, max = Infinity, manageable = false) {
  const list = await api.list<Row & { account: Row }>('/user/installations', {}, 'installations', manageable ? Infinity : max)
  if (!manageable) return list
  const memberships = await api.list<{ organization: { login: string }; role: string }>('/user/memberships/orgs', { state: 'active' })
  const admins = new Set(memberships.filter(m => m.role === 'admin').map(m => m.organization.login))
  admins.add((await api.json<User>('/user')).login)
  return list.filter(i => admins.has(String(i.account.login))).slice(0, max)
}

function continuation(value?: string) {
  if (!value) return 0
  const offset = Buffer.from(value, 'base64url').toString()
  if (!/^\d{1,8}$/.test(offset) || Buffer.from(offset).toString('base64url') !== value) throw new Error('Invalid continuation token')
  return Number(offset)
}

async function installed(api: Api, a: { query: string; owner_prefix?: string; include_archived?: boolean; installation_ids?: string[] }, end: number) {
  const query = a.query.trim().toLowerCase()
  const repos = new Map<string, Repository>()
  const sources = a.installation_ids?.length ? a.installation_ids.map(value => {
    if (!/^[1-9]\d*$/.test(value)) throw new Error('Invalid installation ID')
    return '/user/installations/' + value + '/repositories'
  }) : ['/user/repos']
  for (const source of sources) {
    for await (const items of api.pages<Repository>(source, { sort: 'full_name', direction: 'asc' }, source === '/user/repos' ? undefined : 'repositories')) {
      for (const repo of items) {
        if (a.include_archived === false && repo.archived) continue
        if (a.owner_prefix && !repo.owner.login.toLowerCase().startsWith(a.owner_prefix.toLowerCase())) continue
        if (![repo.full_name, String(repo.description ?? '')].some(v => v.toLowerCase().includes(query))) continue
        repos.set(repo.full_name, repo)
        if (repos.size >= end) return [...repos.values()]
      }
    }
  }
  return [...repos.values()]
}

export const search = [
  read('get_profile', 'Get the connected GitHub account. nickname is the login.', {}, async api => {
    const u = await api.json<User>('/user')
    return { id: String(u.id), nickname: u.login, name: u.name, picture: u.avatar_url, email: u.email }
  }),
  read('get_user_login', 'Identify the connected GitHub login and numeric user ID.', {}, async api => {
    const { login, id } = await api.json<User>('/user')
    return { login, id }
  }),
  read('list_user_orgs', 'List organizations for the connected user.', {}, async api =>
    ({ orgs: (await api.list('/user/orgs')).map(org => org.login) })),
  read('list_user_org_memberships', 'List active organization memberships.', {}, async api =>
    ({ orgs: (await api.list<{ organization: { login: string } }>('/user/memberships/orgs', { state: 'active' })).map(m => m.organization.login) })),
  read('list_installations', 'List GitHub App installations visible to a GitHub App user token. For OAuth or PAT use list_repositories.',
    { limit: opt(id.max(1000)), manageable_only: bool }, async (api, a) => ({ installations: await installations(api, a.limit, a.manageable_only) })),
  read('list_installed_accounts', 'List installation accounts. With OAuth or PAT, fall back to the owners of accessible repositories.', {}, async api => {
    try { return { accounts: (await installations(api)).map(i => i.account) } }
    catch (error) {
      if (!(error instanceof GithubError) || ![403, 404].includes(error.status)) throw error
      const owners = new Map((await api.list<Repository>('/user/repos')).map(repo => [repo.owner.login, repo.owner]))
      return { accounts: [...owners.values()], source: 'accessible_repository_owners' }
    }
  }),
  read('list_repositories', 'List accessible repositories, optionally by owner. page_offset counts results from zero.',
    { ...window, owner: opt(str), include_search_index_status: bool }, (api, a) => visible(api, a)),
  read('list_repositories_by_affiliation', 'List repositories filtered by owner, collaborator or organization_member.',
    { ...window, affiliation: str }, (api, a) => visible(api, a, { affiliation: a.affiliation })),
  read('list_repositories_by_installation', 'List repositories in an accessible GitHub App installation. Requires a GitHub App user token.',
    { ...window, installation_id: id }, (api, a) => visible(api, a, {}, a.installation_id)),
  read('search_installed_repositories_streaming', 'Search accessible repo names and descriptions. Pass next_token for another page. Codex index metadata is unavailable.',
    { query: z.string(), limit, next_token: opt(z.string()), option_enrich_code_search_index_availability: bool,
      option_enrich_code_search_index_request_concurrency_limit: id.optional() }, async (api, a) => {
      const offset = continuation(a.next_token)
      const end = offset + (a.limit ?? 20)
      const items = await installed(api, a, end + 1)
      return { repositories: items.slice(offset, end).map(result), next_token: items.length > end ? Buffer.from(String(end)).toString('base64url') : '' }
    }),
  read('search_installed_repositories_v2', 'Search accessible repositories by name or description and optional installation IDs. Codex index metadata is unavailable.',
    { query: z.string(), limit, owner_prefix: str.optional(), page: id.optional(), installation_ids: opt(z.array(str)), include_archived: bool, include_search_index_status: bool },
    async (api, a) => {
      const count = a.limit ?? 20
      const end = (a.page ?? 1) * count
      const items = await installed(api, a, end)
      return { repositories: items.slice(end - count, end).map(result), owner_prefix_applied: !!a.owner_prefix, archive_filter_applied: a.include_archived === false }
    }),
  read('search_repositories', 'Search GitHub repositories by name, description or qualifiers. Use search for file contents.',
    { query: z.string(), org, topn: opt(id.max(1000)), page: id.optional(), per_page: opt(id.max(100)) }, async (api, a) => {
      const items = await api.list<Repository>('/search/repositories', { q: scoped(a.query, [], a.org), page: a.page, per_page: a.per_page }, 'items', a.topn ?? a.per_page ?? 10)
      return { repositories: items.map(result) }
    }),
  read('search', 'Search GitHub code for keywords and return matching excerpts. Use owner/name, or a short repository name together with org.',
    { query: str, org, topn: limit, repository_name: opt(z.union([str, z.array(str)])) }, async (api, a) => {
      const repos = asArray(a.repository_name).map(name => {
        const value = !name.includes('/') && a.org ? a.org + '/' + name : name
        repository(value)
        return value
      })
      const items = await api.list('/search/code', { q: scoped(a.query, repos, a.org) }, 'items', a.topn ?? 10, 'application/vnd.github.text-match+json')
      return { results: items.map(item => ({ ...item, display_url: item.html_url, display_title: item.path })) }
    }),
  read('search_issues', 'Search issues using GitHub qualifiers, optionally by repository and state.', { ...issueTerms, state }, findIssues('issue')),
  read('search_prs', 'Search pull requests by GitHub query, owner, repository or state.', { ...issueTerms, org, state: opt(z.enum(['open', 'closed', 'all'])) }, findIssues('pr')),
  read('search_commits', 'Search commit messages. An empty query with a single repository lists its recent commits.',
    { ...terms, org, sort: opt(z.enum(['best-match', 'author-date', 'committer-date'])) }, async (api, a) => {
      const names = await selected(api, a)
      const count = a.topn ?? 10
      if (!a.query.trim() && names.length === 1) return { commits: await api.list(repository(names[0]!) + '/commits', {}, undefined, count) }
      const q = scoped(a.query, names, a.org)
      return { commits: await api.list('/search/commits', { q, order: a.order, sort: a.sort === 'best-match' ? undefined : a.sort }, 'items', count) }
    }),
  read('search_branches', 'Search branches by name in a repository. Reuse cursor to fetch the next page.',
    { query: z.string(), owner: str, repo_name: str, cursor: opt(str), page_size: id.max(100).optional() }, async (api, a) => {
      const data = await api.graphql<{ repository: { refs: { nodes: { name: string }[]; pageInfo: { hasNextPage: boolean; endCursor: string } } } }>(
        'query($owner:String!,$name:String!,$query:String!,$first:Int!,$after:String){repository(owner:$owner,name:$name){' +
        'refs(refPrefix:"refs/heads/",query:$query,first:$first,after:$after){nodes{name} pageInfo{hasNextPage endCursor}}}}',
        { owner: a.owner, name: a.repo_name, query: a.query, first: a.page_size ?? 30, after: a.cursor })
      const refs = data.repository.refs
      return { branches: refs.nodes.map(i => ({ branch: i.name })), cursor: refs.pageInfo.hasNextPage ? refs.pageInfo.endCursor : '' }
    }),
]
