import type { ContentBlock, LlmCallConfig } from '@deepseek-ai/dsh-llm'
import { SessionLogOffset, type Session } from '@deepseek-ai/dsh-session'

const maxEvents = 4096
const maxContextCharacters = 14000
const maxMessages = 12
const maxSuggestionCharacters = 280

export interface PredictionInput {
  readonly turnSeq: number
  readonly route: Pick<LlmCallConfig, 'provider' | 'model'>
  readonly transcript: readonly { role: 'user' | 'assistant'; text: string }[]
}

function visibleText(blocks: readonly ContentBlock[]): string {
  return blocks.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n').trim()
}

export async function predictionInput(session: Session): Promise<PredictionInput | null> {
  const { header } = session
  if (header.origin === 'subagent' || header.agentPreset === 'chat') return null
  const route = session.requestHeader()?.config
  if (!route) return null

  const surface = new Set(session.surface.nodes.slice(-maxEvents))
  const events = await session.readEvents(SessionLogOffset(Math.max(0, session.seq - maxEvents)))
  const end = events.findLast(event => event.type === 'turn/start' || event.type === 'turn/end')
  if (end?.type !== 'turn/end' || end.data.reason.kind !== 'completed' || !session.isOwnSeq(end.seq)) return null
  const start = events.findLast(event => event.type === 'turn/start' && event.data.turn === end.data.turn)
  if (!start) return null

  const transcript: Array<{ role: 'user' | 'assistant'; text: string }> = []
  let left = maxContextCharacters
  let humanInTurn = false
  let replyInTurn = false
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]!
    if (event.seq >= end.seq || !surface.has(event.seq)) continue
    const inTurn = event.seq > start.seq
    if (!inTurn && (!humanInTurn || !replyInTurn || transcript.length >= maxMessages || left <= 0)) break

    if (event.type === 'assistant/message' && !event.data.interrupted) {
      const text = visibleText(event.data.message.content)
      if (inTurn && text && !event.data.message.content.some(block => block.type === 'tool-call')) {
        replyInTurn = true
      }
      if (text && left > 0 && transcript.length < maxMessages) {
        const tail = text.slice(-Math.min(left, 4200))
        transcript.push({ role: 'assistant', text: tail })
        left -= tail.length
      }
    }
    if (event.type === 'user/message' && event.data.source.kind === 'user') {
      humanInTurn ||= inTurn
      const text = visibleText(event.data.content)
      if (text && left > 0 && transcript.length < maxMessages) {
        const tail = text.slice(-Math.min(left, 4200))
        transcript.push({ role: 'user', text: tail })
        left -= tail.length
      }
    }
  }
  if (!humanInTurn || !replyInTurn || !transcript.length) return null
  return { turnSeq: end.seq, route: { provider: route.provider, model: route.model }, transcript: transcript.reverse() }
}

export function parseSuggestion(response: string): string | null {
  const source = response.trim().replace(/^```(?:json)?\s*([\s\S]+?)\s*```$/iu, '$1')
  let parsed: unknown
  try { parsed = JSON.parse(source) } catch { return null }
  if (typeof parsed !== 'object' || parsed === null || !('suggestion' in parsed)) return null
  if (typeof parsed.suggestion !== 'string') return null
  const text = parsed.suggestion.trim().replace(/\s+/gu, ' ')
  if (!text || [...text].length > maxSuggestionCharacters || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(text)) return null
  return text
}
