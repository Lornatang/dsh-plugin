import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { parseSuggestion, predictionInput } from '../lib/prediction.js'
import { predictionKey } from '../lib/shared.js'

const event = (seq, type, data) => ({ seq, type, data })
const text = value => [{ type: 'text', text: value }]
const events = [
  event(0, 'turn/start', { turn: 1 }),
  event(1, 'user/message', { source: { kind: 'user' }, content: text('Summarize the notes.') }),
  event(2, 'user/message', { source: { kind: 'hook' }, content: text('Internal context') }),
  event(3, 'tool/result', { message: { content: text('Raw connection data') } }),
  event(4, 'assistant/message', { turn: 1, message: { content: [
    { type: 'reasoning', text: 'Internal reasoning' }, ...text('The review date is undecided.'),
  ] } }),
  event(5, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
]

function session(overrides = {}) {
  return {
    header: {},
    seq: events.length,
    readEvents: async () => events,
    isOwnSeq: () => true,
    surface: { nodes: [1, 2, 3, 4] },
    requestHeader: () => ({ config: { provider: 'local', model: 'fixture' } }),
    ...overrides,
  }
}

test('uses visible human and assistant text from the current session and the last reply route', async () => {
  const input = await predictionInput(session())
  assert.deepEqual(input, {
    turnSeq: 5,
    route: { provider: 'local', model: 'fixture' },
    transcript: [
      { role: 'user', text: 'Summarize the notes.' },
      { role: 'assistant', text: 'The review date is undecided.' },
    ],
  })
})

test('keeps the last request and final answer even after many tool calls and progress updates', async () => {
  const thread = [
    events[0], events[1],
    ...Array.from({ length: 16 }, (_, i) => event(2 + i, 'assistant/message', {
      turn: 1, message: { content: [...text('working'.repeat(650)), ...(i % 2 ? [{ type: 'tool-call' }] : [])] },
    })),
    event(18, 'assistant/message', { turn: 1, message: { content: text('The review date is undecided.') } }),
    event(19, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
  ]
  const input = await predictionInput(session({
    surface: { nodes: thread.map(item => item.seq) }, readEvents: async () => thread,
  }))
  assert.deepEqual(input.transcript.map(item => item.role), ['user', 'assistant'])
  assert.equal(input.transcript[0].text, 'Summarize the notes.')
  assert.equal(input.transcript[1].text, 'The review date is undecided.')
})

test('does not pair a new user message with an earlier reply or tool commentary', async () => {
  for (const last of [
    event(5, 'user/message', { source: { kind: 'user' }, content: text('A newer request') }),
    event(5, 'assistant/message', { turn: 1, message: { content: [...text('Looking up notes'), { type: 'tool-call' }] } }),
  ]) {
    const thread = [...events.slice(0, -1), last, event(6, 'turn/end', events.at(-1).data)]
    assert.equal(await predictionInput(session({
      surface: { nodes: thread.map(item => item.seq) }, readEvents: async () => thread,
    })), null)
  }
})

test('skips chat, subagents, in-progress turns, aborted turns and withdrawn replies', async () => {
  for (const fixture of [
    session({ header: { agentPreset: 'chat' } }),
    session({ header: { origin: 'subagent' } }),
    session({ readEvents: async () => events.slice(0, -1) }),
    session({ readEvents: async () => [...events.slice(0, -1), event(5, 'turn/end', { turn: 1, reason: { kind: 'aborted' } })] }),
    session({ surface: { nodes: [1, 2, 3] } }),
  ]) assert.equal(await predictionInput(fixture), null)
})

test('parses concise drafts and permits the model to skip', () => {
  assert.equal(parseSuggestion('{"suggestion":" 把摘要写成简报。 "}'), '把摘要写成简报。')
  for (const result of ['{"suggestion":null}', 'free text', '{"suggestion":3}', JSON.stringify({ suggestion: 'x'.repeat(281) })]) {
    assert.equal(parseSuggestion(result), null)
  }
})

test('accepts editable drafts with plain keyboard keys or mobile spaces, leaving IME and shortcuts alone', () => {
  const key = (value, extra = {}) => ({ key: value, isComposing: false, ...extra })
  for (const name of ['Tab', 'ArrowRight', 'Enter']) {
    assert.equal(predictionKey(key(name), false), 'accept')
    assert.equal(predictionKey(key(name), true), 'accept')
    for (const modifier of ['ctrlKey', 'altKey', 'metaKey', 'shiftKey', 'isComposing', 'defaultPrevented', 'repeat']) {
      assert.equal(predictionKey(key(name, { [modifier]: true }), false), undefined)
    }
    assert.equal(predictionKey(key(name, { keyCode: 229 }), false), undefined)
  }
  for (const name of [' ', '　']) {
    assert.equal(predictionKey(key(name), true), 'accept')
    assert.equal(predictionKey(key(name), false), undefined)
  }
  assert.equal(predictionKey(key('Escape'), false), 'dismiss')
  assert.equal(predictionKey(key('ArrowLeft'), false), undefined)
  assert.equal(predictionKey(key(' ', { isComposing: true }), true), undefined)
})

test('keeps the client bundle independent of host UI primitives', async () => {
  const client = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
  assert.doesNotMatch(client, /@deepseek-ai\/dsh-client-ui-primitives/u)
})
