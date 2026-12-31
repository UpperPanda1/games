import { useSyncExternalStore } from 'react'
import { PAST } from '../site.ts'

export interface SavedGame {
  guesses: readonly string[]
  hard: boolean
  /** When the game was won or lost, or null while it goes on. */
  finishedAt: number | null
}

export type Games = ReadonlyMap<number, SavedGame>

/** One key per puzzle, so saving a guess writes one line and two tabs cannot erase each other. */
const PREFIX = `game:${PAST}:`

export function loadGames(): Games {
  const games = new Map<number, SavedGame>()
  try {
    for (const key of Object.keys(localStorage)) {
      const no = /^\d+$/.test(key.slice(PREFIX.length)) ? Number(key.slice(PREFIX.length)) : null
      if (!key.startsWith(PREFIX) || no === null) continue
      const game = parse(localStorage.getItem(key))
      if (game) games.set(no, game)
    }
  } catch {
    // Storage is blocked. The site still works, it only forgets.
  }
  return new Map([...games].sort(([a], [b]) => a - b))
}

function parse(text: string | null): SavedGame | null {
  try {
    const { g, h, at }: { g?: unknown; h?: unknown; at?: unknown } = JSON.parse(text ?? '')
    if (typeof g !== 'string' || !/^[a-z]{5}(,[a-z]{5}){0,5}$/.test(g)) return null
    if (at !== null && typeof at !== 'number') return null
    return { guesses: g.split(','), hard: h === 1, finishedAt: at }
  } catch {
    return null
  }
}

let games: Games | null = null
const listeners = new Set<() => void>()

function publish(next: Games) {
  games = next
  for (const listener of listeners) listener()
}

/** Returns false if the browser refused to keep it. The game goes on in memory either way. */
export function saveGame(no: number, game: SavedGame): boolean {
  publish(new Map(games ?? loadGames()).set(no, game))
  try {
    const { guesses, hard, finishedAt } = game
    const text = JSON.stringify({ g: guesses.join(','), h: hard ? 1 : 0, at: finishedAt })
    localStorage.setItem(PREFIX + no, text)
    return true
  } catch {
    return false
  }
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener('storage', reload)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('storage', reload)
  }
}

/** Another tab saved something. A null key means that all storage was cleared. */
function reload(event: StorageEvent) {
  if (event.key === null || event.key.startsWith(PREFIX)) publish(loadGames())
}

function snapshot(): Games {
  games ??= loadGames()
  return games
}

export function useGames(): Games {
  return useSyncExternalStore(subscribe, snapshot)
}

/** The next unfinished puzzle after `after`, going round at the end. Null when all are done. */
export function nextUnplayed(all: Games, count: number, after: number | null): number | null {
  const from = after === null ? count - 1 : after + 1
  for (let i = 0; i < count; i++) {
    const no = (from + i) % count
    if (!all.get(no)?.finishedAt) return no
  }
  return null
}
