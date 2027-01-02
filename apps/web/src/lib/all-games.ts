import { useSyncExternalStore } from 'react'
import { addGuestGames, currentGames, forgetAccount, guestGames, onGamesChange } from './games.ts'
import {
  addGuestGames2048,
  countUnsent2048,
  forget2048,
  guestGames2048,
  onList2048,
} from './games-2048.ts'
import { syncGames } from './sync.ts'
import { sync2048 } from './sync-2048.ts'

/** What an account does with the games of every kind. */

const countUnsent = () =>
  [...currentGames().values()].filter(({ sent }) => !sent).length + countUnsent2048()

function subscribe(listener: () => void) {
  const stops = [onGamesChange(listener), onList2048(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

/** How many games the server does not have yet. */
export const useUnsent = (): number => useSyncExternalStore(subscribe, countUnsent)

export const countGuestGames = (): number => guestGames().size + guestGames2048().size

export function addAllGuestGames(): { added: number; known: number } {
  const [words, others] = [addGuestGames(), addGuestGames2048()]
  return { added: words.added + others.added, known: words.known + others.known }
}

/** Returns false if anything still waits here because of a failure. */
export async function syncAll(): Promise<boolean> {
  const done = await Promise.all([syncGames(), sync2048()])
  return done.every(Boolean)
}

/** Removes an account from this browser. The games come first, because their keys hold its id. */
export function forgetEverything(which: 'sent' | 'all'): void {
  forget2048(which)
  forgetAccount(which)
}
