import {
  decodeSent2048,
  encodeKept2048,
  type Kept2048,
  type Sent2048,
  SYNC_MOVES_2048,
  settle2048,
} from '@games/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setAccount } from '../src/lib/account.ts'
import { forgetEverything } from '../src/lib/all-games.ts'
import {
  addGuestGames2048,
  batch2048,
  countUnsent2048,
  ended2048,
  guestGames2048,
  newer2048,
  open2048,
  save2048,
} from '../src/lib/games-2048.ts'
import { startSync2048, sync2048 } from '../src/lib/sync-2048.ts'
import { idOf, movesOf, savedOf } from './play-2048.ts'

const ANA = { id: 'ana', name: 'Ana', username: 'ana' }
const BEN = { id: 'ben', name: 'Ben', username: 'ben' }
const DAY = 86_400_000

interface Request {
  player: string
  since: number
  games: Sent2048[]
}
let sent: Request[]
let answer: (request: Request) => Response | Promise<Response>
const judge = (games: readonly Sent2048[]) =>
  games.flatMap((game) => settle2048(game, Date.now()) ?? [])
const reply = (rev: number, games: readonly Kept2048[]) =>
  Response.json({ rev, games: encodeKept2048(games) })

beforeEach(() => {
  setAccount(null)
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
  sent = []
  answer = ({ since, games }) => reply(since + 1, judge(games))
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      if (path !== '/api/sync/2048') return Response.json({ rev: 0, games: '' })
      const body = JSON.parse(String(init.body))
      const request = { ...body, games: decodeSent2048(body.games) ?? [] }
      sent.push(request)
      return answer(request)
    }),
  )
})

const whole = movesOf(1)
const part = movesOf(2, 30)

describe('games of 2048 of an account', () => {
  it('stay apart from those of a guest and of other accounts', () => {
    save2048(idOf(1), savedOf(1, whole))
    save2048(idOf(2), savedOf(2, part))
    setAccount(ANA)
    expect([open2048().size, ended2048().size]).toEqual([0, 0])
    save2048(idOf(3), savedOf(3, movesOf(3, 5)))
    setAccount(BEN)
    expect(open2048().size).toBe(0)
    setAccount(null)
    expect([[...open2048().keys()], [...ended2048().keys()]]).toEqual([[idOf(2)], [idOf(1)]])
  })

  it('come from a guest when asked for, marked as older', () => {
    save2048(idOf(1), savedOf(1, whole))
    save2048(idOf(2), savedOf(2, part))
    setAccount(ANA)
    expect(addGuestGames2048()).toEqual({ added: 2, known: 0 })
    expect(guestGames2048().size).toBe(0)
    expect(ended2048().get(idOf(1))?.imported).toBe(true)
  })

  it('leave with the account, except for those that wait', async () => {
    setAccount(ANA)
    save2048(idOf(1), savedOf(1, whole))
    await sync2048()
    save2048(idOf(2), savedOf(2, part))
    forgetEverything('sent')
    expect(Object.keys(localStorage)).toEqual([`2048@ana:${idOf(2)}`])
    setAccount(ANA)
    forgetEverything('all')
    expect(Object.keys(localStorage)).toEqual([])
  })
})

describe('the sync of 2048', () => {
  it('takes over what the server says, and keeps the moves of what was sent', async () => {
    setAccount(ANA)
    save2048(idOf(1), savedOf(1, whole, { score: 999_999 }))
    expect(countUnsent2048()).toBe(1)
    expect(await sync2048()).toBe(true)
    expect(countUnsent2048()).toBe(0)
    expect(ended2048().get(idOf(1))).toMatchObject({ state: 'over', known: true })
    await sync2048()
    expect(sent.map(({ since, games }) => [since, games.length])).toEqual([
      [0, 1],
      [1, 0],
    ])
  })

  it('brings an open game with its moves, and an ended one without', async () => {
    setAccount(ANA)
    const games = judge([
      { id: idOf(1), moves: whole, left: false, imported: false, at: 5 },
      { id: idOf(2), moves: part, left: false, imported: false, at: 6 },
    ])
    answer = () => reply(4, games)
    await sync2048()
    expect(open2048().get(idOf(2))?.moves).toBe(part)
    expect(ended2048().get(idOf(1))?.moves).toBeNull()
  })

  it('does not take back moves that were made while it was under way', async () => {
    setAccount(ANA)
    save2048(idOf(2), savedOf(2, part))
    const longer = movesOf(2, 40)
    answer = ({ since, games }) => {
      if (sent.length === 1) save2048(idOf(2), savedOf(2, longer))
      return reply(since + 1, judge(games))
    }
    await sync2048()
    expect(open2048().get(idOf(2))?.moves).toBe(longer)
    // They wait for the next run, because more may come at any moment.
    expect(countUnsent2048()).toBe(1)
    await sync2048()
    expect(sent.map(({ games }) => games[0]?.moves.length)).toEqual([30, 40])
  })

  it('sends an open game once in a run, however fast it goes on, but its end as well', async () => {
    setAccount(ANA)
    save2048(idOf(1), savedOf(1, whole.slice(0, 20), { state: 'open' }))
    answer = ({ since, games }) => {
      const n = 20 + 10 * sent.length
      if (sent.length < 10) save2048(idOf(1), savedOf(1, whole.slice(0, n)))
      return reply(since + 1, judge(games))
    }
    await sync2048()
    expect(sent).toHaveLength(1)
    expect(open2048().get(idOf(1))?.n).toBe(30)

    answer = ({ since, games }) => {
      if (sent.length === 2) save2048(idOf(1), savedOf(1, whole))
      return reply(since + 1, judge(games))
    }
    await sync2048()
    expect(sent.map(({ games }) => games[0]?.moves.length)).toEqual([20, 30, whole.length])
    expect(countUnsent2048()).toBe(0)
  })

  it('gives way to a better copy from elsewhere', async () => {
    setAccount(ANA)
    save2048(idOf(2), savedOf(2, part))
    const longer = movesOf(2, 90)
    answer = () =>
      reply(7, judge([{ id: idOf(2), moves: longer, left: false, imported: false, at: 9 }]))
    await sync2048()
    expect(open2048().get(idOf(2))).toMatchObject({ n: 90, moves: longer })
  })

  it('sends short games first and a long one alone', () => {
    setAccount(ANA)
    for (let n = 1; n <= 30; n++) save2048(idOf(n), savedOf(n, movesOf(n)))
    save2048(idOf(99), { ...savedOf(99, movesOf(99)), n: SYNC_MOVES_2048 * 2 })
    const done = new Set<string>()
    const next = () => batch2048(done, new Set())
    for (let batch = next(); batch.size > 0; batch = next()) {
      const moves = [...batch.values()].reduce((sum, { n }) => sum + n, 0)
      expect(moves <= SYNC_MOVES_2048 || batch.size === 1).toBe(true)
      for (const id of batch.keys()) done.add(id)
      if (batch.has(idOf(99))) expect(done.size).toBe(31)
    }
    expect(done.size).toBe(31)
  })

  it('stops when the server does not answer for a game', async () => {
    setAccount(ANA)
    save2048(idOf(2), savedOf(2, part))
    answer = ({ since }) => reply(since, [])
    expect(await sync2048()).toBe(true)
    expect(sent).toHaveLength(1)
  })

  it('sends again what a database that was set back has lost', async () => {
    setAccount(ANA)
    save2048(idOf(1), savedOf(1, whole))
    answer = ({ games }) => reply(5, judge(games))
    await sync2048()
    answer = ({ since, games }) => reply(since === 5 ? 1 : 2, judge(games))
    await sync2048()
    expect(sent.at(-1)?.games.map(({ id }) => id)).toEqual([idOf(1)])
    expect(countUnsent2048()).toBe(0)
  })

  it('lets go of the moves after 30 days, and then waits for nothing', async () => {
    setAccount(ANA)
    save2048(idOf(1), savedOf(1, whole))
    await sync2048()
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 31 * DAY)
    await sync2048()
    expect(ended2048().get(idOf(1))?.moves).toBeNull()
    answer = () => reply(0, [])
    await sync2048()
    expect([ended2048().size, countUnsent2048()]).toEqual([1, 0])
  })

  it('asks nothing outside 2048, unless a game waits', async () => {
    setAccount(ANA)
    const stop = startSync2048()
    await vi.waitFor(() => expect(sent).toHaveLength(0))
    stop()
    save2048(idOf(1), savedOf(1, whole))
    const again = startSync2048()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    again()
  })
})

describe('a game that is open in two tabs', () => {
  it('is seen before the next move, even if no event came', () => {
    save2048(idOf(2), savedOf(2, part))
    expect(newer2048(idOf(2))).toBeNull()
    const longer = savedOf(2, movesOf(2, 35))
    const text = JSON.parse(localStorage.getItem(`2048:${idOf(2)}`) ?? '')
    localStorage.setItem(
      `2048:${idOf(2)}`,
      JSON.stringify({ ...text, m: longer.moves, n: 35, p: longer.score }),
    )
    expect(newer2048(idOf(2))?.moves).toBe(longer.moves)
    // Only marked as sent, which changes nothing on the board.
    localStorage.setItem(
      `2048:${idOf(2)}`,
      JSON.stringify({ ...text, m: longer.moves, n: 35, p: longer.score, s: 1 }),
    )
    expect(newer2048(idOf(2))).toBeNull()
  })
})

it.each(['', '{}', '{"m":"lx","o":"open"}', '{"m":null,"o":"open","n":1,"p":1,"t":1,"at":1}'])(
  'skips damaged entries: %s',
  (text) => {
    localStorage.setItem(`2048:${idOf(1)}`, text)
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect([open2048().size, ended2048().size]).toEqual([0, 0])
  },
)
