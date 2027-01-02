import { decodeGames, encodeGames, type SyncedGame, settle } from '@games/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { currentAccount, setAccount } from '../src/lib/account.ts'
import {
  addGuestGames,
  currentGames,
  forgetAccount,
  guestGames,
  type SavedGame,
  saveGame,
} from '../src/lib/games.ts'
import { startSync, syncGames } from '../src/lib/sync.ts'
import { savedName, saveName } from '../src/room/player.ts'

const ANA = { id: 'ana', name: 'Ana', username: 'ana' }
const BEN = { id: 'ben', name: 'Ben', username: 'ben' }
const game = (guesses: string, finishedAt: number | null = null): SavedGame => ({
  guesses: guesses.split(','),
  hard: false,
  finishedAt,
})
const row = (no: number, guesses: string, finishedAt: number | null = null): SyncedGame => ({
  no,
  imported: false,
  hard: false,
  finishedAt,
  guesses: guesses.split(','),
})

interface Sent {
  player: string
  since: number
  games: SyncedGame[]
}
let sent: Sent[]
/** Answers one request. By default the server takes everything and has nothing else. */
let answer: (request: Sent) => Response | Promise<Response>
const accept = ({ since, games }: Sent, extra: SyncedGame[] = []) =>
  Response.json({ rev: since + 1, games: encodeGames([...games, ...extra]) })

beforeEach(() => {
  window.history.replaceState(null, '', '/words')
  setAccount(null)
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
  sent = []
  answer = (request) => accept(request)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body))
      const request = { ...body, games: decodeGames(body.games) ?? [] }
      sent.push(request)
      return answer(request)
    }),
  )
})
const numbers = () => [...currentGames().keys()]

describe('games of an account', () => {
  it('stay apart from those of a guest and of other accounts', () => {
    saveGame(1, game('crane'))
    setAccount(ANA)
    expect(numbers()).toEqual([])
    saveGame(2, game('slate'))
    setAccount(BEN)
    expect(numbers()).toEqual([])
    setAccount(ANA)
    expect(numbers()).toEqual([2])
    setAccount(null)
    expect(numbers()).toEqual([1])
  })

  it('switch when another tab signs in or out', () => {
    saveGame(1, game('crane'))
    localStorage.setItem('account', JSON.stringify(ANA))
    window.dispatchEvent(new StorageEvent('storage', { key: 'account' }))
    expect(currentAccount()).toEqual(ANA)
    expect(numbers()).toEqual([])
  })
})

describe('syncing', () => {
  it('sends nothing without an account', async () => {
    saveGame(1, game('crane'))
    await syncGames()
    expect(sent).toEqual([])
  })

  it('sends what is new once, and asks only for later changes', async () => {
    setAccount(ANA)
    saveGame(1, game('mango', 5))
    answer = (request) => accept(request, [row(9, 'slate,uncle', 7)])
    await syncGames()
    expect(sent).toEqual([{ player: 'ana', since: 0, games: [row(1, 'mango', 5)] }])
    expect(currentGames().get(9)?.guesses).toEqual(['slate', 'uncle'])

    answer = (request) => accept(request)
    await syncGames()
    expect(sent[1]).toEqual({ player: 'ana', since: 1, games: [] })
  })

  it('takes the copy of the server when another device was first', async () => {
    setAccount(ANA)
    saveGame(1, game('crane,mango', 9))
    answer = ({ since }) => Response.json({ rev: since, games: encodeGames([row(1, 'mango', 5)]) })
    await syncGames()
    expect(currentGames().get(1)).toMatchObject({ guesses: ['mango'], finishedAt: 5 })
  })

  it('does not lose a guess that is typed while the request is under way', async () => {
    setAccount(ANA)
    saveGame(1, game('crane'))
    let first = true
    answer = (request) => {
      if (first) saveGame(1, game('crane,slate'))
      first = false
      return accept(request)
    }
    await syncGames()
    expect(currentGames().get(1)?.guesses).toEqual(['crane', 'slate'])
    // The second round brings the server up to date.
    expect(sent.map(({ games }) => games[0]?.guesses.length)).toEqual([1, 2])
  })

  it('sends a long history in parts', async () => {
    setAccount(ANA)
    for (let no = 0; no < 450; no++) saveGame(no, game('crane', no + 1))
    await syncGames()
    expect(sent.map(({ games }) => games.length)).toEqual([200, 200, 50])
    await syncGames()
    expect(sent.at(-1)?.games).toEqual([])
  })

  it('ends when the server judges a finished game differently, after a corrected word', async () => {
    setAccount(ANA)
    saveGame(1, game('crane,mango', 5))
    answer = ({ since, games }) => {
      const settled = games.map((sentGame) => settle(sentGame, 'melon', Date.now()))
      return Response.json({ rev: since + 1, games: encodeGames(settled) })
    }
    expect(await syncGames()).toBe(true)
    expect(sent).toHaveLength(1)
    expect(currentGames().get(1)).toMatchObject({ finishedAt: null, sent: true })
  })

  it('sends everything again when the server was set back to an earlier day', async () => {
    setAccount(ANA)
    saveGame(1, game('crane', 5))
    saveGame(2, game('slate', 6))
    saveGame(3, game('crane,mango', 7))
    answer = ({ games }) => Response.json({ rev: 9, games: encodeGames(games) })
    await syncGames()
    // It lost #2, and knows only the beginning of #3.
    const old = [row(1, 'crane', 5), row(3, 'crane')]
    answer = ({ since, games }) =>
      since === 9
        ? Response.json({ rev: 4, games: encodeGames(old) })
        : Response.json({ rev: 5, games: encodeGames(games) })
    expect(await syncGames()).toBe(true)
    expect(sent.map(({ since, games }) => [since, games.map(({ no }) => no)])).toEqual([
      [0, [1, 2, 3]],
      [9, []],
      [4, [2, 3]],
    ])
    expect(currentGames().get(3)).toMatchObject({ finishedAt: 7, sent: true })
    await syncGames()
    expect(sent.at(-1)).toMatchObject({ since: 5, games: [] })
  })

  it('asks for the next account at once when somebody else signs in', async () => {
    setAccount(ANA)
    const stop = startSync()
    await syncGames()
    answer = (request) => accept(request, request.player === 'ben' ? [row(3, 'slate')] : [])
    forgetAccount('sent')
    setAccount(BEN)
    await vi.waitFor(() => expect(numbers()).toEqual([3]))
    stop()
  })

  it('goes on without a game that the server does not know', async () => {
    setAccount(ANA)
    saveGame(1, game('crane', 5))
    answer = ({ since }) => Response.json({ rev: since, games: '' })
    await syncGames()
    expect(sent).toHaveLength(1)
    expect(currentGames().get(1)?.guesses).toEqual(['crane'])
  })

  it('keeps unsent games for later when there is no network', async () => {
    setAccount(ANA)
    saveGame(1, game('crane', 5))
    answer = () => Promise.reject(new TypeError('offline'))
    expect(await syncGames()).toBe(false)
    answer = (request) => accept(request)
    expect(await syncGames()).toBe(true)
    expect(sent.at(-1)?.games).toEqual([row(1, 'crane', 5)])
  })

  it('stops, but keeps the games on screen, when the session has ended', async () => {
    setAccount(ANA)
    saveGame(1, game('crane', 5))
    answer = () => Response.json({ error: { code: 'signed_out' } }, { status: 401 })
    await syncGames()
    expect(currentAccount()).toEqual({ ...ANA, ended: true })
    expect(numbers()).toEqual([1])
    await syncGames()
    expect(sent).toHaveLength(1)
  })

  it('gives nothing to the next account that signs in meanwhile', async () => {
    setAccount(ANA)
    saveGame(1, game('crane', 5))
    answer = (request) => {
      setAccount(BEN)
      return accept(request, [row(3, 'slate')])
    }
    await syncGames()
    expect(numbers()).toEqual([])
  })

  it('starts by itself after a finished game, not after every guess', async () => {
    setAccount(ANA)
    const stop = startSync()
    const pause = () => new Promise((resolve) => setTimeout(resolve, 20))
    try {
      await pause()
      expect(sent).toHaveLength(1)
      saveGame(1, game('crane'))
      await pause()
      expect(sent).toHaveLength(1)
      saveGame(1, game('crane,mango', 5))
      await pause()
      expect(sent).toHaveLength(2)
    } finally {
      stop()
    }
  })
})

describe('games from before the account', () => {
  it('move into it, and the better copy stays', () => {
    saveGame(1, game('crane', 5))
    saveGame(2, game('slate', 9))
    setAccount(ANA)
    saveGame(2, game('mango', 3))
    expect(guestGames().size).toBe(2)
    expect(addGuestGames()).toEqual({ added: 1, known: 1 })
    expect(guestGames().size).toBe(0)
    expect(currentGames().get(1)).toMatchObject({ guesses: ['crane'], imported: true })
    expect(currentGames().get(2)?.guesses).toEqual(['mango'])
  })
})

describe('signing out', () => {
  it('leaves no name for whoever uses the browser next', () => {
    setAccount(ANA)
    saveName('Ana')
    forgetAccount('sent')
    expect(savedName()).toBe('')
  })

  it('clears this browser, except for games that never reached the server', async () => {
    setAccount(ANA)
    saveGame(1, game('crane', 5))
    await syncGames()
    saveGame(2, game('slate', 6))
    forgetAccount('sent')
    expect(currentAccount()).toBeNull()
    expect(Object.keys(localStorage).filter((key) => key.includes('ana'))).toEqual([
      'game@ana:past:2',
    ])
    setAccount(ANA)
    expect(numbers()).toEqual([2])
    // All of them have to come again, so the revision starts at zero.
    await syncGames()
    expect(sent.at(-1)?.since).toBe(0)

    forgetAccount('all')
    expect(Object.keys(localStorage).filter((key) => key.includes('ana'))).toEqual([])
  })
})
