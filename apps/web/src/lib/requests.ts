import { useSyncExternalStore } from 'react'
import { onAccountChange } from './account.ts'

/** How many people wait for an answer to their friend request, as the server said last. */
let waiting = 0
const listeners = new Set<() => void>()

export function setWaiting(count: number): void {
  if (count === waiting) return
  waiting = count
  for (const listener of listeners) listener()
}

onAccountChange(() => setWaiting(0))

export function useWaiting(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => waiting,
  )
}
