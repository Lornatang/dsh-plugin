import { useSyncExternalStore } from 'react'

const enabledKey = 'dsh-composer-predictions:enabled'
const tabHintKey = 'dsh-composer-predictions:tab-hint-seen'
const listeners = new Set<() => void>()

function read(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

let enabled = read(enabledKey) !== 'false'
let tabHintSeen = read(tabHintKey) === 'true'

function notify(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function syncPreference(event: StorageEvent): void {
  if (event.key !== enabledKey && event.key !== tabHintKey && event.key !== null) return
  enabled = read(enabledKey) !== 'false'
  tabHintSeen = read(tabHintKey) === 'true'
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

export function dismissTabHint(): void {
  if (tabHintSeen) return
  tabHintSeen = true
  save(tabHintKey, true)
}

export function useEnabled(): boolean {
  return useSyncExternalStore(subscribe, () => enabled)
}

export function useTabHintSeen(): boolean {
  return useSyncExternalStore(subscribe, () => tabHintSeen)
}
