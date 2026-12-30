import { useSyncExternalStore } from 'react'

const enabledKey = 'dsh-composer-predictions:enabled'
const hintKey = 'dsh-composer-predictions:tab-hint-seen'
const listeners = new Set<() => void>()

function read(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

let enabled = read(enabledKey) !== 'false'
let hintSeen = read(hintKey) === 'true'

function notify(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function syncPreference(event: StorageEvent): void {
  if (event.key !== enabledKey && event.key !== hintKey && event.key !== null) return
  enabled = read(enabledKey) !== 'false'
  hintSeen = read(hintKey) === 'true'
  notify()
}

function save(key: string, value: boolean): void {
  try { localStorage.setItem(key, String(value)) } catch { /* In-memory preference still works. */ }
  notify()
}

export function setEnabled(value: boolean): void {
  enabled = value
  save(enabledKey, value)
}

export function dismissShortcutHint(): void {
  if (hintSeen) return
  hintSeen = true
  save(hintKey, true)
}

export function useEnabled(): boolean {
  return useSyncExternalStore(subscribe, () => enabled)
}

export function useShortcutHintSeen(): boolean {
  return useSyncExternalStore(subscribe, () => hintSeen)
}
