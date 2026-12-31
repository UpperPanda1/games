import type { Account } from '@games/core'
import { useSyncExternalStore } from 'react'

/** Who is signed in, as this browser remembers it, so that it knows without a request. */
export interface SavedAccount extends Account {
  /** The server no longer knows the session. The games stay until the player signs in again. */
  ended?: true
}

const KEY = 'account'
let account = load()
const listeners = new Set<() => void>()

function load(): SavedAccount | null {
  try {
    const { id, name, email, ended } = JSON.parse(localStorage.getItem(KEY) ?? '')
    if (typeof id !== 'string' || typeof name !== 'string' || typeof email !== 'string') return null
    return { id, name, email, ...(ended === true && { ended }) }
  } catch {
    return null
  }
}

function publish(next: SavedAccount | null) {
  if (JSON.stringify(next) === JSON.stringify(account)) return
  account = next
  for (const listener of listeners) listener()
}

export function currentAccount(): SavedAccount | null {
  return account
}

export function setAccount(next: SavedAccount | null): void {
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch {
    // Storage is blocked, so the account lasts until the page closes.
  }
  publish(next)
}

export function onAccountChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

window.addEventListener('storage', ({ key }) => {
  if (key === KEY || key === null) publish(load())
})

export function useAccount(): SavedAccount | null {
  return useSyncExternalStore(onAccountChange, currentAccount)
}
