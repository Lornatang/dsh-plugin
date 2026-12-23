import { useSyncExternalStore } from 'react'

const key = 'dsh-composer-predictions:enabled'
const listeners = new Set<() => void>()

function read(): boolean {
  try { return localStorage.getItem(key) !== 'false' } catch { return true }
}

let enabled = read()

function notify(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function syncPreference(event: StorageEvent): void {
  if (event.key !== key && event.key !== null) return
  enabled = read()
  notify()
}

export function setEnabled(value: boolean): void {
  enabled = value
  try { localStorage.setItem(key, String(value)) } catch { /* In-memory preference still works. */ }
  notify()
}

export function useEnabled(): boolean {
  return useSyncExternalStore(subscribe, () => enabled)
}
