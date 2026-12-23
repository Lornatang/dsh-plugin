import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { SessionId } from '@deepseek-ai/dsh-session'
import { apply } from '../lib/index.js'

const sessionId = SessionId('prediction-host-test')
const suggestion = JSON.stringify({ suggestion: 'Next step' })
const events = [
  { seq: 0, type: 'turn/start', data: { turn: 1 } },
  { seq: 1, type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Help me.' }] } },
  { seq: 2, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Done.' }] } } },
  { seq: 3, type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
]

class FakeResponse extends EventEmitter {
  status = 0
  body = ''
  destroyed = false
  writableEnded = false

  writeHead(status) { this.status = status }
  end(body = '') {
    this.body = body
    this.writableEnded = true
  }
  close() {
    this.destroyed = true
    this.emit('close')
  }
}

function request() {
  return {
    method: 'POST',
    url: `/plugins/composer-predictions?session=${sessionId}`,
    headers: {
      host: '127.0.0.1:4100',
      'content-type': 'application/json',
      'sec-fetch-site': 'same-origin',
    },
  }
}

function setup(stream) {
  const routes = []
  const cleanups = []
  const agent = {
    id: sessionId,
    status: 'idle',
    inbox: { nextTurn: [], nextStep: [] },
    session: {
      header: {},
      seq: events.length,
      readEvents: async () => events,
      isOwnSeq: () => true,
      surface: { nodes: [1, 2], contentGeneration: 1 },
      requestHeader: () => ({ config: { provider: 'local', model: 'fixture' } }),
    },
  }
  const effect = (fn) => {
    const cleanup = fn()
    if (typeof cleanup === 'function') cleanups.push(cleanup)
  }
  const ctx = {
    effect,
    on() {},
    inject(_names, cb) {
      cb({ effect, webServer: { register(route) { routes.push(route); return () => {} } } })
    },
    agents: { get(id) { return id === sessionId ? agent : undefined } },
    llm: {
      async prepareCall(config, _signal, configure) {
        const controls = configure({ ...config }, { reasoning: { efforts: [{ id: 'low' }] } })
        return {
          config: { provider: 'local', model: 'fixture', ...controls },
          stream: options => stream(options),
        }
      },
    },
  }
  apply(ctx)
  assert.equal(routes.length, 1)
  return {
    handler: routes[0].handler,
    cleanup() { for (const dispose of cleanups.reverse()) dispose() },
  }
}

async function* replyWithSuggestion() {
  yield { type: 'block-start', index: 0, blockType: 'text' }
  yield { type: 'text-delta', index: 0, text: suggestion }
  yield { type: 'block-end', index: 0, block: { type: 'text', text: suggestion } }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

test('budgets enough output tokens for the 280-character suggestion limit', async () => {
  const observed = []
  const { handler, cleanup } = setup(async function* (options) {
    observed.push(options.maxTokens)
    yield* replyWithSuggestion()
  })
  const res = new FakeResponse()
  try {
    await handler(request(), res, { principal: { kind: 'owner' } })
  } finally {
    cleanup()
  }
  assert.deepEqual(observed, [512])
  assert.deepEqual(JSON.parse(res.body), { suggestion: { turnSeq: 3, text: 'Next step' } })
})

test('cancels an abandoned prediction and retries the same turn after cancellation', async () => {
  let calls = 0
  let firstSignal
  const started = Promise.withResolvers()
  const { handler, cleanup } = setup(async function* (options) {
    calls += 1
    if (calls === 1) {
      firstSignal = options.signal
      started.resolve()
      await new Promise((_, reject) => {
        const abort = () => reject(new Error('prediction aborted'))
        if (firstSignal.aborted) abort()
        else firstSignal.addEventListener('abort', abort, { once: true })
      })
    }
    yield* replyWithSuggestion()
  })
  const res = new FakeResponse()
  const pending = handler(request(), res, { principal: { kind: 'owner' } })
  try {
    await started.promise
    res.close()
    const cancelled = firstSignal.aborted
      ? Promise.resolve()
      : new Promise(resolve => firstSignal.addEventListener('abort', resolve, { once: true }))
    await Promise.race([
      cancelled,
      delay(250).then(() => { throw new Error('client disconnect did not cancel the model call') }),
    ])
    await pending
    const next = new FakeResponse()
    await handler(request(), next, { principal: { kind: 'owner' } })
    assert.equal(calls, 2)
    assert.deepEqual(JSON.parse(next.body), { suggestion: { turnSeq: 3, text: 'Next step' } })
  } finally {
    cleanup()
    await pending.catch(() => {})
  }
})

test('keeps a shared prediction alive while another request still waits', async () => {
  let calls = 0
  let finish
  const started = Promise.withResolvers()
  const { handler, cleanup } = setup(async function* (options) {
    calls += 1
    started.resolve()
    await new Promise(resolve => {
      finish = resolve
      options.signal.addEventListener('abort', resolve, { once: true })
    })
    yield* replyWithSuggestion()
  })
  const first = new FakeResponse()
  const second = new FakeResponse()
  const one = handler(request(), first, { principal: { kind: 'owner' } })
  const two = handler(request(), second, { principal: { kind: 'owner' } })
  try {
    await started.promise
    await delay(20)
    first.close()
    assert.equal(calls, 1)
    finish()
    await Promise.all([one, two])
    assert.equal(calls, 1)
    assert.equal(first.body, '')
    assert.deepEqual(JSON.parse(second.body), { suggestion: { turnSeq: 3, text: 'Next step' } })
  } finally {
    cleanup()
    await Promise.allSettled([one, two])
  }
})
