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
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]!
    if (event.seq >= end.seq || !surface.has(event.seq)) continue
    const inTurn = event.seq > start.seq
    if ((!inTurn && !humanInTurn) || transcript.length >= maxMessages || left <= 0) break

    // Scan backwards. Only the final answer in a run of assistant messages belongs
    // in the transcript. Progress updates must not crowd out the request itself.
    let role: 'user' | 'assistant'
    let text: string
    if (event.type === 'assistant/message') {
      if (transcript.at(-1)?.role === 'assistant') continue
      const { message, interrupted } = event.data
      if (interrupted || message.content.some(block => block.type === 'tool-call')) {
        if (!transcript.length) return null
        continue
      }
      role = 'assistant'
      text = visibleText(message.content)
      if (!text && !transcript.length) return null
    } else if (event.type === 'user/message' && event.data.source.kind === 'user') {
      if (!transcript.length) return null
      role = 'user'
      text = visibleText(event.data.content)
      if (inTurn && text) humanInTurn = true
    } else continue
    if (!text) continue
    const tail = text.slice(-Math.min(left, 4200))
    transcript.push({ role, text: tail })
    left -= tail.length
  }
  if (!humanInTurn) return null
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
