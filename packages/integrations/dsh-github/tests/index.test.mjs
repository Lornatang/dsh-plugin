import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { ToolsService } from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import { apply } from '../lib/index.js'
import { registerRoutes } from '../lib/routes.js'
import { startMockMcp } from './mock-mcp.mjs'

process.env.DSH_GITHUB_ENCRYPTION_KEY = Buffer.alloc(32, 18).toString('base64')

test('browser authorization and cancellation use separate authenticated routes', async () => {
  let route
  let received
  let cancelled = false
  let disconnected = false
  const snapshot = { status: 'idle', toolCount: 0, readOnly: false, oauthAvailable: true }
  const bridge = {
    snapshot: () => snapshot,
    async connect(input) { received = input; return snapshot },
    async cancel() { cancelled = true; return snapshot },
    async disconnect() { disconnected = true; return snapshot },
  }
  registerRoutes({ register(value) { route = value; return () => {} } }, bridge)
  const peer = { signal: new AbortController().signal, principal: { kind: 'owner' } }
  const server = createServer((req, res) => void route.handler(req, res, peer))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}/plugins/github`
  try {
    const invalid = await fetch(base + '/connect', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: 'oauth', token: 'unexpected' }) })
    assert.equal(invalid.status, 400)
    const response = await fetch(base + '/connect', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: 'oauth' }) })
    assert.equal(response.status, 200)
    assert.deepEqual(received, { source: 'oauth' })
    assert.equal((await fetch(base + '/cancel', { method: 'POST' })).status, 200)
    assert.equal(cancelled, true)
    assert.equal(disconnected, false)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
})

test('routes require a live DSH peer and write tools request approval', async () => {
  const root = await mkdtemp(join(tmpdir(), 'github-routes-'))
  const mock = await startMockMcp()
  let route
  let peer
  const handlers = new Map()
  const cleanup = []
  const ctx = {
    tools: { register: () => () => {} }, logger: { info() {}, warn() {}, error() {} },
    profileContext: { patchPath: join(root, 'cordis.patch.yml') },
    get: (name) => name === 'webServer' ? web : undefined,
    on: (name, listener) => { handlers.set(name, listener); return () => handlers.delete(name) },
    effect: (setup) => { cleanup.push(setup()) },
  }
  const web = { register(value) { route = value; return () => { if (route === value) route = undefined } } }
  const server = createServer((req, res) => route ? void route.handler(req, res, peer) : res.writeHead(404).end())
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}/plugins/github`
  try {
    apply(ctx, { serverName: 'github', url: mock.url, toolCallTimeoutMs: 2000, toolsets: 'repos,issues', readOnly: false, credentialSource: 'saved' })
    assert.equal(route.auth, 'required')
    assert.equal((await fetch(base + '/status')).status, 401)
    peer = { signal: AbortSignal.abort() }
    assert.equal((await fetch(base + '/disconnect', { method: 'POST' })).status, 401)
    peer = { signal: new AbortController().signal, principal: { kind: 'guest' } }
    assert.equal((await fetch(base + '/status')).status, 403)
    peer.principal.kind = 'owner'
    assert.equal((await fetch(base + '/disconnect', { method: 'POST', headers: { origin: 'https://example.invalid' } })).status, 403)
    const invalid = await fetch(base + '/connect', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: 'token', token: 'testtoken', extra: true }) })
    assert.equal(invalid.status, 400)
    const response = await fetch(base + '/connect', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: 'token', token: 'testtoken' }) })
    const status = await response.json()
    assert.equal(status.status, 'ready')
    assert.doesNotMatch(JSON.stringify(status), /testtoken/)
    const pre = handlers.get('tools/pre-execute')
    const allow = async () => ({ kind: 'allow' })
    assert.equal((await pre({ name: 'mcp__github__push_files' }, allow)).kind, 'ask')
    assert.equal((await pre({ name: 'mcp__github__get_file_contents' }, allow)).kind, 'allow')
    assert.equal((await pre({ name: 'mcp__github__push_files' }, async () => ({ kind: 'deny', reason: 'denied' }))).kind, 'deny')
    assert.equal((await fetch(base + '/disconnect', { method: 'POST' })).status, 200)
  } finally {
    for (const dispose of cleanup.reverse()) await dispose?.()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await mock.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('real DSH tool pipeline dispatches reads and denies writes without an approval channel', async () => {
  const root = await mkdtemp(join(tmpdir(), 'github-policy-'))
  const mock = await startMockMcp()
  const ctx = new Context()
  ctx.provide('systemPrompt', { tools: () => () => {} })
  new ToolsService(ctx)
  ctx.tools.setRoot(new NativeToolRegistry())
  let route
  ctx.provide('webServer', { register(value) { route = value; return () => { route = undefined } } })
  const pluginCtx = ctx.extend({ profileContext: { patchPath: join(root, 'cordis.patch.yml') } })
  const peer = { signal: new AbortController().signal, principal: { kind: 'owner' } }
  const server = createServer((req, res) => route ? void route.handler(req, res, peer) : res.writeHead(404).end())
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}/plugins/github`
  try {
    apply(pluginCtx, { serverName: 'github', url: mock.url, toolCallTimeoutMs: 2000, toolsets: 'repos,issues', readOnly: false, credentialSource: 'saved' })
    const connected = await fetch(base + '/connect', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: 'token', token: 'testtoken' }) })
    assert.equal((await connected.json()).status, 'ready')
    const { results: [read, write] } = await ctx.tools.execute({
      calls: [
        { type: 'tool-call', id: 'read', name: 'mcp__github__get_file_contents', arguments: '{"path":"README.md"}' },
        { type: 'tool-call', id: 'write', name: 'mcp__github__push_files', arguments: '{}' },
      ],
      signal: new AbortController().signal,
    })
    assert.equal(read.result.isError, false)
    assert.match(read.result.content[0].text, /README\.md/)
    assert.equal(write.result.error.info.code, 'APPROVAL_UNAVAILABLE')
    assert.deepEqual(mock.calls.map(({ name }) => name), ['get_file_contents'])
    await fetch(base + '/disconnect', { method: 'POST' })
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await mock.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('real DSH dispatches Codex tools and blocks unapproved writes before any API request', async t => {
  const root = await mkdtemp(join(tmpdir(), 'github-codex-'))
  const ctx = new Context()
  ctx.provide('systemPrompt', { tools: () => () => {} })
  new ToolsService(ctx)
  ctx.tools.setRoot(new NativeToolRegistry())
  const fetch = globalThis.fetch
  const env = process.env.GITHUB_TOKEN
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push([init.method, String(url)])
    return Response.json({ login: 'octocat', id: 1 })
  }
  process.env.GITHUB_TOKEN = 'fixture-token'
  t.after(async () => {
    globalThis.fetch = fetch
    if (env === undefined) delete process.env.GITHUB_TOKEN
    else process.env.GITHUB_TOKEN = env
    await rm(root, { recursive: true, force: true })
  })
  const child = ctx.extend({ profileContext: { patchPath: join(root, 'cordis.patch.yml') } })
  const { Config } = await import('../lib/config.js')
  const ready = Promise.withResolvers()
  child.provide('webServer', { register(route) { ready.resolve(route); return () => {} } })
  apply(child, Config({ credentialSource: 'env' }))
  const route = await ready.promise
  const getStatus = () => new Promise(resolve => route.handler({ method: 'GET', url: '/plugins/github/status', headers: {} },
    { writeHead() {}, end(text) { resolve(JSON.parse(text)) } }, { signal: new AbortController().signal, principal: { kind: 'owner' } }))
  for (let attempt = 0; attempt < 100 && (await getStatus()).status !== 'ready'; attempt++) await new Promise(resolve => setTimeout(resolve, 5))
  assert.equal((await getStatus()).toolCount, 89)
  const { results: [read, write] } = await ctx.tools.execute({
    calls: [
      { type: 'tool-call', id: 'read', name: 'mcp__github__get_user_login', arguments: '{}' },
      { type: 'tool-call', id: 'write', name: 'mcp__github__rerun_workflow_job', arguments: '{"repo_full_name":"octo/example","job_id":34}' },
    ],
    signal: new AbortController().signal,
  })
  assert.equal(read.result.isError, false)
  assert.equal(JSON.parse(read.result.content[0].text).login, 'octocat')
  assert.equal(write.result.error.info.code, 'APPROVAL_UNAVAILABLE')
  assert.deepEqual(calls, [['GET', 'https://api.github.com/user'], ['GET', 'https://api.github.com/user']])
})
