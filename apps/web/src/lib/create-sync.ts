import { currentAccount, onAccountChange, setAccount } from './account.ts'
import { RequestError, request } from './queries.ts'
import { setWaiting } from './requests.ts'

const LONG_AWAY = 5 * 60_000

/** What differs between the games of the site. `Key` names one saved game. */
export interface Shelf<Key, Game> {
  path: string
  /** Whether the player is in this game now. Another one asks the server only if it has to. */
  active(): boolean
  /**
   * The next games that the server does not have, except for some. Empty when all are there.
   * `tried` were sent in this run already, and wait here because they went on since.
   */
  batch(except: ReadonlySet<Key>, tried: ReadonlySet<Key>): ReadonlyMap<Key, Game>
  encode(batch: ReadonlyMap<Key, Game>): string
  /** The change on the server up to which this browser has everything. */
  revision(id: string): number
  /**
   * Takes over the answer to `batch`, and returns the games in it. Throws if it is damaged.
   * `rewound` means that the database was set back to an earlier day.
   */
  store(
    id: string,
    batch: ReadonlyMap<Key, Game>,
    answer: Answer & { rewound: boolean },
  ): Iterable<Key>
  onChange(listener: () => void): () => void
  hasUnsent(): boolean
  hasUnsentFinished(): boolean
}

interface Answer {
  games: string
  rev: number
  /** How many people want to be friends. */
  asked?: number
}

export function createSync<Key, Game>(shelf: Shelf<Key, Game>) {
  let lastSync = 0
  let running: { player: string | undefined; done: Promise<boolean> } | null = null

  /**
   * Brings this browser and the account to the same state. Returns false if that did not work, and
   * then the games wait here. Only one runs at a time, since a second would send the same games.
   */
  function sync({ closing = false } = {}): Promise<boolean> {
    const player = currentAccount()?.id
    if (running && running.player === player) return running.done
    // One for somebody else has to end first. It stops by itself after its request.
    const before = running?.done ?? Promise.resolve(true)
    const mine = {
      player,
      done: before
        .then(() => exchangeAll(closing))
        .then(
          () => true,
          () => false,
        )
        .finally(() => {
          if (running === mine) running = null
        }),
    }
    running = mine
    return mine.done
  }

  async function exchangeAll(closing: boolean): Promise<void> {
    const account = currentAccount()
    if (!account || account.ended) return
    const { id } = account
    /** Games that the server did not answer for, such as a day it does not have. */
    const unknown = new Set<Key>()
    const tried = new Set<Key>()

    let batch = shelf.batch(unknown, tried)
    do {
      const since = shelf.revision(id)
      const answer = await exchange(id, since, batch, closing)
      // Someone signed out or in while the request was under way.
      if (currentAccount()?.id !== id) return
      const known = new Set(shelf.store(id, batch, { ...answer, rewound: answer.rev < since }))
      if (answer.asked !== undefined) setWaiting(answer.asked)
      for (const key of batch.keys()) {
        tried.add(key)
        if (!known.has(key)) unknown.add(key)
      }
      batch = shelf.batch(unknown, tried)
    } while (batch.size > 0)
    lastSync = Date.now()
  }

  async function exchange(
    player: string,
    since: number,
    batch: ReadonlyMap<Key, Game>,
    closing: boolean,
  ): Promise<Answer> {
    const body = { player, since, games: shelf.encode(batch) }
    try {
      const response = await request(shelf.path, {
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

  const wanted = () => shelf.active() || shelf.hasUnsent()

  /** Asks for news when the player comes to this game, unless that was done a moment ago. */
  function wake() {
    if (Date.now() - lastSync > LONG_AWAY) sync()
  }

  /** Syncs whenever it helps: at the start, after a finished game, and on leaving and returning. */
  function start(): () => void {
    const onLeaveOrReturn = () => {
      if (document.visibilityState === 'hidden') {
        if (shelf.hasUnsent()) sync({ closing: true })
      } else if (wanted()) wake()
    }
    const syncIfWanted = () => {
      if (wanted()) sync()
    }
    const stops = [
      onAccountChange(() => void sync()),
      shelf.onChange(() => {
        if (shelf.hasUnsentFinished()) sync()
      }),
    ]
    window.addEventListener('online', syncIfWanted)
    document.addEventListener('visibilitychange', onLeaveOrReturn)
    syncIfWanted()
    return () => {
      for (const stop of stops) stop()
      window.removeEventListener('online', syncIfWanted)
      document.removeEventListener('visibilitychange', onLeaveOrReturn)
    }
  }

  return { sync, wake, start }
}
