export const predictionPath = '/plugins/composer-predictions'

export interface Prediction {
  readonly turnSeq: number
  readonly text: string
}

export function predictionKey(event: {
  readonly key: string
  readonly isComposing: boolean
  readonly keyCode?: number
  readonly defaultPrevented?: boolean
  readonly repeat?: boolean
  readonly ctrlKey?: boolean
  readonly metaKey?: boolean
  readonly altKey?: boolean
  readonly shiftKey?: boolean
}, mobile: boolean): 'accept' | 'dismiss' | undefined {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229
    || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  if (event.key === 'Escape') return 'dismiss'
  if (event.key === (mobile ? ' ' : 'Tab')) return 'accept'
}
