import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

const { LlmAdapter } = await import(process.env.DSH_PREDICTION_TEST_LLM)
const model = 'prediction-test'
const reply = 'The outline is ready. The review date is still open.'
const draft = 'Turn the outline into a short project update.'

class ModelFixture extends LlmAdapter {
  async listModels() {
    return [{ id: model, name: 'Prediction Test', contextWindow: 32000 }]
  }

  async resolveModel(provider, id) {
    return { provider, id, name: 'Prediction Test', contextWindow: 32000 }
  }

  async *stream(options) {
    let value = reply
    if (options.purpose === 'composer-prediction') {
      const input = options.messages[0].content[0].text
      const transcript = JSON.parse(input)
      assert.equal(transcript.at(-1).text, reply)
      assert.equal(transcript.at(-1).role, 'assistant')
      assert.equal(options.tools, undefined)
      assert.equal(options.maxTokens, 512)
      const human = transcript.findLast(message => message.role === 'user')
      assert.ok(human?.text)
      console.log('[prediction-fixture] predicting')
      if (human.text.includes('wait for the prediction')) {
        try { await delay(900, undefined, { signal: options.signal }) } catch (error) {
          if (options.signal?.aborted) console.log('[prediction-fixture] cancelled')
          throw error
        }
      }
      value = JSON.stringify({ suggestion: human.text.includes('skip the prediction') ? null : draft })
      console.log('[prediction-fixture] prediction')
    } else if (options.purpose === undefined) {
      console.log('[prediction-fixture] conversation')
    }
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: value }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: value } }
    yield { type: 'usage', usage: { inputTokens: 8, outputTokens: 8 } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

export const name = 'prediction-model-fixture'
export const inject = ['llm']
export function apply(ctx) {
  ctx.llm.registerAdapter([model], new ModelFixture())
}
