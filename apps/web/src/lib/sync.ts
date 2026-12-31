import { decodeGames, encodeGames, SYNC_LIMIT } from '@games/core'
import { useSyncExternalStore } from 'react'
import { PAST } from '../site.ts'
import { currentAccount, onAccountChange, setAccount } from './account.ts'
import {
  currentGames,
  onGamesChange,
  revision,
  type SavedGame,
  storeSynced,
  toSynced,
} from './games.ts'
import { RequestError, request } from './queries.ts'

const LONG_AWAY = 5 * 60_000

let lastSync = 0
let failed = false
let running: Promise<boolean> | null = null
const listeners = new Set<() => void>()

/**
 * Brings this browser and the account to the same state. Returns false if that did not work, and
 * then the games wait here. Only one runs at a time, since a second would send the same games.
 */
export function syncGames({ closing = false } = {}): Promise<boolean> {
  running ??= exchangeAll(closing)
    .then(
      () => true,
      () => false,
    )
    .then((worked) => {
      running = null
      failed = !worked
      for (const listener of listeners) listener()
      return worked
    })
  return running
}

async function exchangeAll(closing: boolean): Promise<void> {
  const account = currentAccount()
  if (!account || account.ended) return
  const { id } = account
  /** Games that the server did not answer for, such as a day it does not have. */
  const unknown = new Set<number>()
  const waiting = () =>
    [...currentGames()].filter(([no, game]) => !game.sent && !unknown.has(no)).slice(0, SYNC_LIMIT)

  let batch = waiting()
  do {
    const answer = await exchange(id, batch, closing)
    // Someone signed out or in while the request was under way.
    if (currentAccount()?.id !== id) return
    const rows = decodeGames(answer.games)
    if (!rows) throw new Error('The answer cannot be read')
    storeSynced(id, rows, answer.rev)
    const known = new Set(rows.map(({ no }) => no))
    for (const [no] of batch) if (!known.has(no)) unknown.add(no)
    batch = waiting()
  } while (batch.length > 0)
  lastSync = Date.now()
}

async function exchange(
  player: string,
  games: readonly [number, SavedGame][],
  closing: boolean,
): Promise<{ rev: number; games: string }> {
  const body = {
    player,
    since: revision(player),
    games: encodeGames(games.map(([no, game]) => toSynced(no, game))),
  }
  try {
    const response = await request(`/api/sync/${PAST}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      // Lets the request finish although the page is going away.
      keepalive: closing,
    })
    return await response.json()
  } catch (error) {
    const account = currentAccount()
    const over = error instanceof RequestError && /^(signed_out|other_account)$/.test(error.code)
    if (over && account?.id === player) setAccount({ ...account, ended: true })
    throw error
  }
}

/** Syncs whenever it helps: at the start, after a finished game, and on leaving and returning. */
export function startSync(): () => void {
  const hasFinished = () =>
    [...currentGames().values()].some(({ sent, finishedAt }) => !sent && finishedAt !== null)
  const onLeaveOrReturn = () => {
    if (document.visibilityState === 'hidden') {
      if ([...currentGames().values()].some(({ sent }) => !sent)) syncGames({ closing: true })
    } else if (Date.now() - lastSync > LONG_AWAY) syncGames()
  }
  const sync = () => void syncGames()
  const stops = [
    onAccountChange(sync),
    onGamesChange(() => {
      if (hasFinished()) sync()
    }),
  ]
  window.addEventListener('online', sync)
  document.addEventListener('visibilitychange', onLeaveOrReturn)
  sync()
  return () => {
    for (const stop of stops) stop()
    window.removeEventListener('online', sync)
    document.removeEventListener('visibilitychange', onLeaveOrReturn)
  }
}

/** Whether the last try failed. */
export function useSyncFailed(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => failed,
  )
}
