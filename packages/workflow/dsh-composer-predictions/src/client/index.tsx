import * as React from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { InputState } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-responsive/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { predictionKey, predictionPath, type Prediction } from '../shared.js'
import { dismissTabHint, setEnabled, syncPreference, useEnabled, useTabHintSeen } from './preferences.js'
import { styles } from './styles.js'

export const name = '@lornatang/dsh-composer-predictions'
export const inject = ['slots', 'locale']
const ns = 'composerPredictions'

const en = {
  toggle: 'Show predictions',
  description: 'Suggest your next message after a reply.',
  accept: 'Insert suggested draft',
  suggestion: 'Suggested next message',
  space: 'Space',
}
const zh: typeof en = {
  toggle: '显示预测',
  description: '回复结束后，为你的下一条消息提供建议。',
  accept: '插入建议草稿',
  suggestion: '下一条消息建议',
  space: '空格',
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    composerPredictions: keyof typeof en
  }
}

type Translated = PropsLocale<typeof ns>
type OverlayProps = PropsRuntime<'conversation.input.overlay'> & Translated
type Candidate = Prediction & { readonly sessionId: string; readonly draftRev: number; readonly accepted: boolean }

const dismissed = new Map<string, number>()
function dismiss(sessionId: string, turnSeq: number): void {
  dismissed.delete(sessionId)
  dismissed.set(sessionId, turnSeq)
  if (dismissed.size > 128) dismissed.delete(dismissed.keys().next().value!)
}

function canInsert(input: InputState): boolean {
  return input.phase === 'plain' && input.draft === '' && !input.attachmentIds.length && !input.queue.length
}

async function fetchPrediction(sessionId: string, signal: AbortSignal): Promise<Prediction | null> {
  const url = predictionPath + '?' + new URLSearchParams({ session: sessionId })
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal })
  if (!response.ok) return null
  const { suggestion } = await response.json() as { suggestion?: Prediction }
  return suggestion && Number.isSafeInteger(suggestion.turnSeq) && typeof suggestion.text === 'string'
    ? suggestion : null
}

function Overlay({ sessionId, useSession, useInput, inputActions, useMobile, t }: OverlayProps) {
  const enabled = useEnabled()
  const mobile = useMobile()
  const showShortcutHint = !useTabHintSeen() || mobile
  const ready = useSession((session: SessionSnapshot) => session.openState === 'open' && !session.running && !session.blank
    && !session.removed && !session.subagent && !session.pendingSubmissions.length && !session.awaitingFirstTurn)
  const input: InputState = useInput((value: InputState) => value)
  const latest = React.useRef(input)
  const marker = React.useRef<HTMLDivElement>(null)
  const [candidate, setCandidate] = React.useState<Candidate | null>(null)
  const request = React.useRef<AbortController | null>(null)

  React.useLayoutEffect(() => {
    latest.current = input
    if (!canInsert(input)) request.current?.abort()
    if (candidate?.sessionId !== sessionId) return
    if (candidate.accepted) {
      // Keep the same suggestion while editing, but retire it when the draft is submitted.
      if (input.phase === 'sending' || input.phase === 'submitting' || input.queue.length) setCandidate(null)
    } else if (!canInsert(input) || input.draftRev !== candidate.draftRev) {
      dismiss(sessionId, candidate.turnSeq)
      setCandidate(null)
    }
  }, [candidate, input, sessionId])

  React.useEffect(() => {
    setCandidate(null)
    if (!enabled || !ready || !canInsert(latest.current)) return
    const controller = new AbortController()
    request.current = controller
    const { draftRev } = latest.current
    void fetchPrediction(sessionId, controller.signal).then(prediction => {
      if (!prediction || controller.signal.aborted || dismissed.get(sessionId) === prediction.turnSeq) return
      if (latest.current.draftRev !== draftRev || !canInsert(latest.current)) {
        dismiss(sessionId, prediction.turnSeq)
        return
      }
      setCandidate({ ...prediction, sessionId, draftRev, accepted: false })
    }).catch(() => {})
    return () => {
      controller.abort()
      if (request.current === controller) request.current = null
    }
  }, [enabled, ready, sessionId])

  const visible = enabled && ready && canInsert(input) && candidate?.sessionId === sessionId
    && (candidate.accepted || input.draftRev === candidate.draftRev) ? candidate : null

  const accept = React.useCallback((): boolean => {
    if (!visible || !canInsert(latest.current)) return false
    const span = inputActions.captureInsertion()
    if (span.draftRev !== input.draftRev || !inputActions.insertText(visible.text, span)) return false
    dismiss(sessionId, visible.turnSeq)
    if (!visible.accepted) setCandidate({ ...visible, accepted: true })
    return true
  }, [input.draftRev, inputActions, sessionId, visible])

  React.useLayoutEffect(() => {
    if (!visible || !marker.current) return
    const card = marker.current.closest('[data-composer-card]')
    const editor = card?.querySelector<HTMLElement>('[data-composer-input]')
    if (!editor?.isContentEditable) return

    const keydown = (event: KeyboardEvent) => {
      const action = predictionKey(event, mobile)
      if (action === 'dismiss') {
        dismiss(sessionId, visible.turnSeq)
        setCandidate(null)
      } else {
        if (action !== 'accept' || !accept()) return
        if (!mobile) dismissTabHint()
      }
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const beforeInput = (event: InputEvent) => {
      if (!event.defaultPrevented && !event.isComposing && event.cancelable && event.inputType === 'insertText'
        && mobile && event.data === ' ' && accept()) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }
    editor.addEventListener('keydown', keydown, true)
    editor.addEventListener('beforeinput', beforeInput, true)
    return () => {
      editor.removeEventListener('keydown', keydown, true)
      editor.removeEventListener('beforeinput', beforeInput, true)
    }
  }, [accept, mobile, sessionId, visible])

  return visible ? (
    <div ref={marker} data-dsh-composer-prediction>
      <span aria-live="polite" aria-label={t('suggestion')} title={visible.text}>{visible.text}</span>
      {showShortcutHint && <button type="button" title={visible.text} aria-label={t('accept')}
        onPointerDown={event => event.preventDefault()}
        onClick={() => {
          if (accept()) {
            marker.current?.closest('[data-composer-card]')?.querySelector<HTMLElement>('[data-composer-input]')
              ?.focus({ preventScroll: true })
          }
        }}>{mobile ? t('space') : 'Tab'}</button>}
    </div>
  ) : null
}

function PredictionSwitch({ checked, onChange, label, describedBy }: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  describedBy: string
}) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} aria-describedby={describedBy}
    data-dsh-prediction-switch onClick={() => { onChange(!checked) }}>
    <span />
  </button>
}

function ComposerSettings({ t }: Translated) {
  const enabled = useEnabled()
  const descriptionId = React.useId()
  return <div data-dsh-prediction-setting>
    <div>
      <div>{t('toggle')}</div>
      <div id={descriptionId}>{t('description')}</div>
    </div>
    <PredictionSwitch checked={enabled} onChange={setEnabled} label={t('toggle')} describedBy={descriptionId} />
  </div>
}

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(ns, { en, zh }))
  ctx.effect(() => {
    const style = document.createElement('style')
    style.textContent = styles
    document.head.append(style)
    window.addEventListener('storage', syncPreference)
    return () => {
      style.remove()
      window.removeEventListener('storage', syncPreference)
    }
  })
  ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
    name: 'conversation.input.overlay', id: name, locale: ns,
  }, Overlay))
  ctx.slots.inject('settings.general.group.interaction.item', () => ctx.slots.register({
    name: 'settings.general.group.interaction.item', id: name, order: 10, locale: ns,
  }, ComposerSettings))
}
