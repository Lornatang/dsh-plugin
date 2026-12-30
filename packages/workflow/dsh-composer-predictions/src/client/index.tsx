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
import { isSpace, predictionKey, predictionPath, type Prediction } from '../shared.js'
import { dismissShortcutHint, setEnabled, syncPreference, useEnabled, useShortcutHintSeen } from './preferences.js'
import { styles } from './styles.js'

export const name = '@lornatang/dsh-composer-predictions'
export const inject = ['slots', 'locale']
const ns = 'composerPredictions'

const en = {
  toggle: 'Show predictions',
  description: 'Suggest your next message based on the conversation. Press Tab to accept.',
  mobileDescription: 'Suggest your next message based on the conversation. Press Space to accept.',
  suggestion: 'Suggested next message',
  tab: 'Press Tab to accept',
  space: 'Space to accept',
}
const zh: typeof en = {
  toggle: '显示预测',
  description: '根据对话内容建议下一条消息。按 Tab 键接受。',
  mobileDescription: '根据对话内容建议下一条消息。按空格键接受。',
  suggestion: '下一条消息建议',
  tab: '按 Tab 键接受',
  space: '按空格键接受',
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    composerPredictions: keyof typeof en
  }
}

type Translated = PropsLocale<typeof ns>
type OverlayProps = PropsRuntime<'conversation.input.overlay'> & Translated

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

// The DSH overlay sits outside the editor. Reserve the same space as the
// wrapped draft without putting ghost text in Lexical's editable document.
function alignPreview(preview: HTMLElement, editor: HTMLElement): () => void {
  const anchor = preview.closest<HTMLElement>('[data-composer-overlay]')!
  const scroll = editor.closest<HTMLElement>('[data-input-scroll]')
  const syncScroll = () => { preview.scrollTop = scroll?.scrollTop ?? 0 }
  const layout = () => {
    const field = editor.getBoundingClientRect()
    const origin = anchor.getBoundingClientRect()
    const style = getComputedStyle(editor)
    const top = parseFloat(style.paddingTop)
    const left = parseFloat(style.paddingLeft)
    preview.style.top = field.top - origin.top + top + (scroll?.scrollTop ?? 0) + 'px'
    preview.style.left = field.left - origin.left + left + 'px'
    preview.style.width = field.width - left - parseFloat(style.paddingRight) + 'px'
    preview.style.maxHeight = 'calc(var(--dsh-composer-text-max-height, 14lh) - ' + style.paddingTop + ')'
    editor.style.setProperty('--dsh-prediction-height', top + preview.scrollHeight + 'px')
    syncScroll()
  }
  const observer = new ResizeObserver(layout)
  observer.observe(editor)
  observer.observe(preview)
  scroll?.addEventListener('scroll', syncScroll)
  layout()
  return () => {
    observer.disconnect()
    scroll?.removeEventListener('scroll', syncScroll)
    editor.style.removeProperty('--dsh-prediction-height')
  }
}

function Overlay(props: OverlayProps) {
  const enabled = useEnabled()
  const ready = props.useSession((session: SessionSnapshot) => session.openState === 'open' && !session.running && !session.blank
    && !session.removed && !session.subagent && !session.pendingSubmissions.length && !session.awaitingFirstTurn)
  return enabled && ready ? <TurnPrediction key={props.sessionId} {...props} /> : null
}

function TurnPrediction({ sessionId, useInput, inputActions, useMobile, t }: OverlayProps) {
  const mobile = useMobile()
  const showShortcutHint = !useShortcutHintSeen()
  const input: InputState = useInput((value: InputState) => value)
  const marker = React.useRef<HTMLDivElement>(null)
  const imeFrame = React.useRef(0)
  // A cancelled composition can advance draftRev and rebind the key handlers
  // before the next paint. Keep the pending unmask across those revisions.
  React.useLayoutEffect(() => () => cancelAnimationFrame(imeFrame.current), [])
  // undefined = not fetched yet, null = skipped or dismissed for this turn.
  const [candidate, setCandidate] = React.useState<Prediction | null>()
  const empty = canInsert(input)
  const submitting = input.phase === 'sending' || input.phase === 'submitting' || input.queue.length > 0

  React.useEffect(() => {
    if (submitting) setCandidate(null)
    if (!empty || candidate !== undefined) return
    const controller = new AbortController()
    void fetchPrediction(sessionId, controller.signal).catch(() => null).then(prediction => {
      if (controller.signal.aborted) return
      setCandidate(prediction && dismissed.get(sessionId) !== prediction.turnSeq ? prediction : null)
    })
    return () => controller.abort()
  }, [candidate, empty, sessionId, submitting])

  const visible = empty ? candidate : null
  React.useLayoutEffect(() => {
    const preview = marker.current
    if (!visible || !preview) return
    const editor = preview.closest('[data-composer-card]')?.querySelector<HTMLElement>('[data-composer-input]')
    if (!editor?.isContentEditable) return
    const resetLayout = alignPreview(preview, editor)
    // A process key can precede compositionstart, and the selection Enter can
    // arrive just after compositionend. Leave that frame to the input method.
    const pauseForIme = () => {
      cancelAnimationFrame(imeFrame.current)
      preview.style.visibility = 'hidden'
      imeFrame.current = requestAnimationFrame(() => {
        imeFrame.current = 0
        preview.style.removeProperty('visibility')
      })
    }
    const accept = () => {
      const span = inputActions.captureInsertion()
      if (span.draftRev !== input.draftRev || !inputActions.insertText(visible.text, span)) return false
      dismissShortcutHint()
      return true
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.keyCode === 229) return pauseForIme()
      if (imeFrame.current || editor.hasAttribute('data-composer-composing')) return
      const action = predictionKey(event, mobile)
      if (action === 'dismiss') {
        dismiss(sessionId, visible.turnSeq)
        setCandidate(null)
      } else if (action !== 'accept' || !accept()) return
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const beforeInput = (event: InputEvent) => {
      if (!event.defaultPrevented && !event.isComposing && event.cancelable && event.inputType === 'insertText'
        && mobile && isSpace(event.data) && !editor.hasAttribute('data-composer-composing') && accept()) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }
    editor.addEventListener('keydown', keydown, true)
    editor.addEventListener('beforeinput', beforeInput, true)
    editor.addEventListener('compositionend', pauseForIme, true)
    return () => {
      resetLayout()
      editor.removeEventListener('keydown', keydown, true)
      editor.removeEventListener('beforeinput', beforeInput, true)
      editor.removeEventListener('compositionend', pauseForIme, true)
    }
  }, [input.draftRev, inputActions, mobile, sessionId, visible])

  return visible ? (
    <div ref={marker} data-dsh-composer-prediction>
      <span aria-live="polite" aria-label={t('suggestion')}>{visible.text}</span>
      {showShortcutHint && <span data-dsh-prediction-hint>{mobile ? t('space') : t('tab')}</span>}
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

function ComposerSettings({ t, useMobile }: PropsRuntime<'settings.general.group.interaction.item'> & Translated) {
  const mobile = useMobile()
  const enabled = useEnabled()
  const descriptionId = React.useId()
  return <div data-dsh-prediction-setting>
    <div>
      <div>{t('toggle')}</div>
      <div id={descriptionId}>{t(mobile ? 'mobileDescription' : 'description')}</div>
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
