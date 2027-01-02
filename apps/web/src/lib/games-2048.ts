import {
  decodeKept2048,
  encodeSent2048,
  type Kept2048,
  replaces2048,
  SYNC_GAMES_2048,
  SYNC_MOVES_2048,
} from '@games/core'
import { useSyncExternalStore } from 'react'
import { currentAccount, onAccountChange } from './account.ts'

/** One game in this browser. The server judges it again, so these figures are for display. */
export interface Saved2048 extends Omit<Kept2048, 'id' | 'moves'> {
  /** Null for a game that has ended and that the server has had for a while. */
  moves: string | null
  /** When the server took this copy. Missing while it waits to be sent. */
  sent?: number
  /** The server has some copy of it, perhaps an older one. */
  known?: true
}

export type Games2048 = ReadonlyMap<string, Saved2048>

/** One key for each game, and keys of its own for every account, as in games.ts. */
const GUEST = '2048:'
const prefixOf = (account: string) => `2048@${account}:`
const REVISION = 'sync-2048@'
/** If the database is set back, the browser sends again what was lost. Cloudflare goes back 30 days. */
const KEEP_MOVES = 30 * 86_400_000

function prefix(): string {
  const account = currentAccount()
  return account ? prefixOf(account.id) : GUEST
}

function readText(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const STATES: readonly Saved2048['state'][] = ['open', 'left', 'over']

function parse(text: string | null): Saved2048 | null {
  try {
    const { m, o, n, p, t, at, i, s, k }: Record<string, unknown> = JSON.parse(text ?? '')
    const state = STATES.find((known) => known === o)
    if (!state || !(m === null ? state !== 'open' : /^[urdl]+$/.test(String(m)))) return null
    if (![n, p, t, at].every((figure) => typeof figure === 'number')) return null
    return {
      state,
      moves: m === null ? null : String(m),
      n: Number(n),
      score: Number(p),
      top: Number(t),
      at: Number(at),
      imported: i === 1,
      ...(typeof s === 'number' && { sent: s }),
      ...(k === 1 && { known: true }),
    }
  } catch {
    return null
  }
}

const textOf = ({ moves, state, n, score, top, at, imported, sent, known }: Saved2048) =>
  JSON.stringify({
    m: moves,
    o: state,
    n,
    p: score,
    t: top,
    at,
    ...(imported && { i: 1 }),
    ...(sent !== undefined && { s: sent }),
    ...(known && { k: 1 }),
  })

function write(key: string, game: Saved2048): boolean {
  try {
    localStorage.setItem(key, textOf(game))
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

function load(from: string): Map<string, Saved2048> {
  const games = new Map<string, Saved2048>()
  try {
    for (const key of Object.keys(localStorage)) {
      const id = key.slice(from.length)
      if (!key.startsWith(from) || !/^[0-9a-f]{16}$/.test(id)) continue
      const game = parse(localStorage.getItem(key))
      if (game) games.set(id, game)
    }
  } catch {
    // Storage is blocked. The site still works, it only forgets.
  }
  return games
}

/**
 * Open games stand apart from the others. A move changes only the first, so the long list is
 * neither copied nor looked through several times a second. Null when it has to be read again.
 */
let shelf: { open: Map<string, Saved2048>; ended: Games2048 } | null = null

function current() {
  if (!shelf) {
    const all = [...load(prefix())]
    shelf = {
      open: new Map(all.filter(([, { state }]) => state === 'open')),
      ended: new Map(all.filter(([, { state }]) => state !== 'open')),
    }
  }
  return shelf
}

/** Puts games into memory. One without a value is gone. */
function place(games: Iterable<readonly [string, Saved2048 | null]>): void {
  const { open } = current()
  let ended: Map<string, Saved2048> | undefined
  for (const [id, game] of games) {
    open.delete(id)
    if (game?.state === 'open') open.set(id, game)
    else if (game || current().ended.has(id)) {
      ended ??= new Map(current().ended)
      if (game) ended.set(id, game)
      else ended.delete(id)
    }
  }
  if (ended) shelf = { open, ended }
}

type Listener = () => void
function channel() {
  const listeners = new Set<Listener>()
  return {
    tell() {
      for (const listener of listeners) listener()
    },
    on(listener: Listener): Listener {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** A game has ended, or the list changed in another way. Not for a move in an open game. */
const list = channel()
export const onList2048 = list.on
/** Something came from another tab, another device or another account. */
const outside = channel()
export const onOutside2048 = outside.on

export const ended2048 = (): Games2048 => current().ended
export const open2048 = (): Games2048 => current().open

export function useEnded2048(): Games2048 {
  return useSyncExternalStore(onList2048, ended2048)
}

/** Games whose copy in storage is older than the one in memory, because the browser is full. */
const refused = new Set<string>()

/** Returns false if the browser refused to keep it. The game goes on in memory either way. */
export function save2048(id: string, game: Saved2048): boolean {
  const saved = write(prefix() + id, game)
  if (saved) refused.delete(id)
  else refused.add(id)
  place([[id, game]])
  if (game.state !== 'open') list.tell()
  return saved
}

/** For a false start that nobody else knows of. */
export function drop2048(id: string): void {
  erase(prefix() + id)
  place([[id, null]])
  list.tell()
}

/**
 * The saved copy, if it is not the one this tab knows. A tab that the browser had put to sleep
 * hears nothing of the others, so this is asked before each move.
 */
export function newer2048(id: string): Saved2048 | null {
  if (refused.has(id)) return null
  const saved = parse(readText(prefix() + id))
  const known = current().open.get(id) ?? current().ended.get(id)
  if (!saved) return null
  place([[id, saved]])
  // Only marked as sent by another tab, perhaps.
  return saved.moves === known?.moves && saved.state === known.state ? null : saved
}

/** Other tabs can change thousands at once, after a sync. */
const changed = new Set<string>()
window.addEventListener('storage', ({ key }) => {
  if (key !== null && !key.startsWith(prefix())) return
  if (key === null) shelf = null
  else changed.add(key.slice(prefix().length))
  if (changed.size > 1) return
  const from = prefix()
  setTimeout(() => {
    if (from === prefix()) place([...changed].map((id) => [id, parse(readText(from + id))]))
    changed.clear()
    list.tell()
    outside.tell()
  }, 30)
})

onAccountChange(() => {
  shelf = null
  list.tell()
  outside.tell()
})

export function revision2048(id: string): number {
  return Number(readText(REVISION + id)) || 0
}

const unsent = () =>
  [...current().open, ...current().ended].filter(([, { sent }]) => sent === undefined)

export const countUnsent2048 = (): number => unsent().length
export const hasUnsentEnded2048 = (): boolean =>
  [...current().ended.values()].some(({ sent }) => sent === undefined)

/**
 * Short games first, and a long one alone, so that it can never hold up the others. An open game
 * goes once in a run. It changes several times a second, so sending it until nothing is new would
 * not end before the player rests.
 */
export function batch2048(except: ReadonlySet<string>, tried: ReadonlySet<string>): Games2048 {
  const batch = new Map<string, Saved2048>()
  let moves = 0
  const waiting = unsent().filter(
    ([id, { state }]) => !except.has(id) && !(state === 'open' && tried.has(id)),
  )
  for (const [id, game] of waiting.sort(([, a], [, b]) => a.n - b.n)) {
    moves += game.n
    if (batch.size > 0 && (batch.size >= SYNC_GAMES_2048 || moves > SYNC_MOVES_2048)) break
    batch.set(id, game)
  }
  return batch
}

export const encode2048 = (batch: Games2048): string =>
  encodeSent2048(
    [...batch].map(([id, { moves, state, imported, at }]) => ({
      id,
      moves: moves ?? '',
      left: state === 'left',
      imported,
      at,
    })),
  )

interface Answer {
  games: string
  rev: number
  rewound: boolean
}

/** Takes over the copies of the server, by the rules of `storeSynced` in games.ts. */
export function store2048(
  account: string,
  asked: Games2048,
  { games, rev, rewound }: Answer,
): string[] {
  const rows = decodeKept2048(games)
  if (!rows) throw new Error('The answer cannot be read')
  const now = Date.now()
  const own = prefixOf(account)
  const next = new Map<string, Saved2048>()
  let kept = true
  if (rewound) {
    erase(REVISION + account)
    for (const [id, { sent, known, ...game }] of [...open2048(), ...ended2048()]) {
      // Without its moves it cannot be sent again. It stays here, and waits for nothing.
      if (sent === undefined || game.moves === null) continue
      write(own + id, game)
      next.set(id, game)
    }
  }
  for (const { id, moves, ...row } of rows) {
    const mine = next.get(id) ?? open2048().get(id) ?? ended2048().get(id)
    const wentOn = mine && mine.sent === undefined && mine !== asked.get(id)
    if (wentOn && replaces2048(mine, row)) {
      const game: Saved2048 = { ...mine, known: true }
      write(own + id, game)
      next.set(id, game)
      continue
    }
    const same = mine?.n === row.n && mine.score === row.score
    const game: Saved2048 = {
      ...row,
      moves: row.state === 'open' ? moves : same ? mine.moves : null,
      sent: now,
      known: true,
    }
    kept = write(own + id, game) && kept
    next.set(id, game)
  }
  for (const [id, game] of ended2048()) {
    if (next.has(id) || game.moves === null || now - (game.sent ?? now) < KEEP_MOVES) continue
    const short = { ...game, moves: null }
    write(own + id, short)
    next.set(id, short)
  }
  // A game that did not fit has to come again next time.
  if (kept && rev !== revision2048(account)) {
    try {
      localStorage.setItem(REVISION + account, String(rev))
    } catch {
      // Then everything comes again.
    }
  }
  if (next.size > 0) {
    place(next)
    list.tell()
    outside.tell()
  }
  return rows.map(({ id }) => id)
}

export const guestGames2048 = (): Games2048 => load(GUEST)

/** Moves the guest's games into the account. */
export function addGuestGames2048(): { added: number; known: number } {
  let [added, known] = [0, 0]
  for (const [id, game] of guestGames2048()) {
    const mine = open2048().get(id) ?? ended2048().get(id)
    if (mine && !replaces2048(game, mine)) known++
    else {
      const incoming: Saved2048 = { ...game, imported: true }
      // Not moved is better than lost, so a full storage leaves the guest's copy where it is.
      if (!write(prefix() + id, incoming)) continue
      place([[id, incoming]])
      added++
    }
    erase(GUEST + id)
  }
  list.tell()
  outside.tell()
  return { added, known }
}

/** Takes the games of an account out of this browser. `sent` leaves those that wait. */
export function forget2048(which: 'sent' | 'all'): void {
  const account = currentAccount()
  if (!account) return
  const own = prefixOf(account.id)
  for (const [id, { sent }] of load(own)) {
    if (which === 'all' || sent !== undefined) erase(own + id)
  }
  erase(REVISION + account.id)
  shelf = null
}
