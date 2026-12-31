import { replaces, type SyncedGame } from '@games/core'
import { useSyncExternalStore } from 'react'
import { PAST } from '../site.ts'
import { currentAccount, onAccountChange, setAccount } from './account.ts'

export interface SavedGame {
  guesses: readonly string[]
  hard: boolean
  /** When the game was won or lost, or null while it goes on. */
  finishedAt: number | null
  /** Played before the account, and added to it later. */
  imported?: true
  /** The account on the server has this copy. */
  sent?: true
}

export type Games = ReadonlyMap<number, SavedGame>

/**
 * One key per puzzle, so saving a guess writes one line and two tabs cannot erase each other.
 * Every account has keys of its own, so two people can share a browser.
 */
const GUEST = `game:${PAST}:`
const prefixOf = (id: string) => `game@${id}:${PAST}:`
const REVISION = 'sync@'
/** The name typed last for a room, see room/player.ts. */
export const NAME_KEY = 'player-name'

function prefix(): string {
  const account = currentAccount()
  return account ? prefixOf(account.id) : GUEST
}

export function loadGames(from = prefix()): Games {
  const games = new Map<number, SavedGame>()
  try {
    for (const key of Object.keys(localStorage)) {
      const no = /^\d+$/.test(key.slice(from.length)) ? Number(key.slice(from.length)) : null
      if (!key.startsWith(from) || no === null) continue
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
    const { g, h, at, i, s }: Record<string, unknown> = JSON.parse(text ?? '')
    if (typeof g !== 'string' || !/^[a-z]{5}(,[a-z]{5}){0,5}$/.test(g)) return null
    if (at !== null && typeof at !== 'number') return null
    return {
      guesses: g.split(','),
      hard: h === 1,
      finishedAt: at,
      ...(i === 1 && { imported: true }),
      ...(s === 1 && { sent: true }),
    }
  } catch {
    return null
  }
}

function write(key: string, { guesses, hard, finishedAt, imported, sent }: SavedGame): boolean {
  try {
    const marks = { ...(imported && { i: 1 }), ...(sent && { s: 1 }) }
    const text = { g: guesses.join(','), h: hard ? 1 : 0, at: finishedAt, ...marks }
    localStorage.setItem(key, JSON.stringify(text))
    return true
  } catch {
    return false
  }
}

function erase(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // Nothing could have been saved either.
  }
}

/** Null when it has to be read again. */
let games: Games | null = null
const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

/** Returns false if the browser refused to keep it. The game goes on in memory either way. */
export function saveGame(no: number, game: SavedGame): boolean {
  const saved = write(prefix() + no, game)
  games = new Map(currentGames()).set(no, game)
  notify()
  return saved
}

/** The games of whoever is signed in, or of the guest. */
export function currentGames(): Games {
  games ??= loadGames()
  return games
}

export function onGamesChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

let announced = false
// Another tab saved something, or cleared all storage, which gives a null key. This listens all
// the time, not only while a screen shows games: a stale copy would otherwise overwrite a game
// that was finished in the other tab. A sync there can bring thousands of these events, so the
// screens hear about them together.
window.addEventListener('storage', ({ key }) => {
  if (key !== null && !key.startsWith(prefix())) return
  games = null
  if (announced) return
  announced = true
  setTimeout(() => {
    announced = false
    notify()
  }, 30)
})

onAccountChange(() => {
  games = null
  notify()
})

export function useGames(): Games {
  return useSyncExternalStore(onGamesChange, currentGames)
}

/** The change on the server up to which this browser has everything. */
export function revision(id: string): number {
  try {
    return Number(localStorage.getItem(REVISION + id)) || 0
  } catch {
    return 0
  }
}

/**
 * Takes over the copies of the server, which has the last word on every game in `asked`. Only a
 * game that went on here in the meantime stays, and is sent again. `rewound` means that the
 * database was set back to an earlier day: then nothing here counts as sent any more, except for
 * what this answer holds.
 */
export function storeSynced(
  id: string,
  asked: ReadonlyMap<number, SavedGame>,
  rows: readonly SyncedGame[],
  rev: number,
  rewound = false,
): void {
  const next = new Map(currentGames())
  let kept = true
  if (rewound) {
    // Erasing works on a full storage too, so the next answer cannot look like this again.
    erase(REVISION + id)
    for (const [no, { sent, ...mine }] of next) {
      if (!sent) continue
      write(prefixOf(id) + no, mine)
      next.set(no, mine)
    }
  }
  for (const row of rows) {
    const { no, guesses, hard, imported, finishedAt } = row
    const mine = next.get(no)
    const changed = mine && !mine.sent && mine !== asked.get(no)
    if (changed && replaces(toSynced(no, mine), row)) continue
    const game: SavedGame = {
      guesses,
      hard,
      finishedAt,
      ...(imported && { imported: true }),
      sent: true,
    }
    kept = write(prefixOf(id) + no, game) && kept
    next.set(no, game)
  }
  // A game that did not fit has to come again next time.
  if (kept && rev !== revision(id)) {
    try {
      localStorage.setItem(REVISION + id, String(rev))
    } catch {
      // Then everything comes again.
    }
  }
  if (rows.length === 0 && !rewound) return
  games = next
  notify()
}

export function toSynced(no: number, game: SavedGame): SyncedGame {
  const { guesses, hard, finishedAt, imported = false } = game
  return { no, guesses, hard, finishedAt, imported }
}

/** What was played in this browser without an account. */
export function guestGames(): Games {
  return loadGames(GUEST)
}

/** Moves the guest's games into the account. `known` are those it had a better copy of. */
export function addGuestGames(): { added: number; known: number } {
  const next = new Map(currentGames())
  let [added, known] = [0, 0]
  for (const [no, game] of guestGames()) {
    const incoming: SavedGame = { ...game, imported: true }
    const mine = next.get(no)
    if (!mine || replaces(toSynced(no, incoming), toSynced(no, mine))) {
      // Not moved is better than lost, so a full storage leaves the guest's copy where it is.
      if (!write(prefix() + no, incoming)) continue
      next.set(no, incoming)
      added++
    } else known++
    erase(GUEST + no)
  }
  games = next
  notify()
  return { added, known }
}

/**
 * Removes an account from this browser. `sent` leaves the games that the server does not have
 * yet. They are sent when the same person signs in here again.
 */
export function forgetAccount(which: 'sent' | 'all'): void {
  const account = currentAccount()
  if (!account) return
  const own = prefixOf(account.id)
  for (const [no, game] of loadGames()) {
    if (which === 'all' || game.sent) erase(own + no)
  }
  erase(REVISION + account.id)
  erase(NAME_KEY)
  setAccount(null)
}
