import {
  type Circle,
  type ClientMessage2048,
  canMove2048,
  createRoom2048,
  idsFor,
  play2048,
  type RoomConfig2048,
  type RoomEvent2048,
  type RoomState2048,
  type ServerMessage2048,
  seatFor,
  step2048,
  viewFor2048,
} from '@games/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../src/app/routes.tsx'
import { setAccount } from '../src/lib/account.ts'
import { openRooms } from '../src/lib/open-rooms.ts'
import { createQueryClient } from '../src/lib/queries.ts'
import { changeSettings } from '../src/lib/settings.ts'

const CODE = 'K7MPQ2Z'
const PATH = `/2048/r/${CODE}`
const LONG: RoomConfig2048 = { mode: 'long', end: 'all' }
const RACE: RoomConfig2048 = { mode: 'race', tile: 7, rounds: 1 }
const TIME: RoomConfig2048 = { mode: 'time', minutes: 1, rounds: 3 }

/** The room's real rules, with the network and the storage left out. */
class LocalRoom {
  state: RoomState2048
  socket: FakeSocket | null = null
  seat = -1
  /** Every lot that came from the page. */
  lots: Extract<ClientMessage2048, { type: 'moves' }>[] = []
  slow = false
  games = 0
  constructor(config: RoomConfig2048) {
    this.state = createRoom2048(config, Date.now())
  }
  run(event: RoomEvent2048) {
    const { state, problem } = step2048(this.state, event, Date.now())
    this.state = state
    return problem
  }
  ids() {
    this.games++
    return Array.from({ length: idsFor(this.state.config) }, (_, i) =>
      (this.games * 1000 + i).toString(16).padStart(16, 'b3'),
    )
  }
  hear(message: ClientMessage2048) {
    if (message.type === 'hello') {
      this.run({ type: 'join', token: message.token, name: message.name })
      this.seat = seatFor(this.state, message) ?? -1
    } else {
      if (message.type === 'moves') this.lots.push(message)
      const event = message.type === 'start' ? { ...message, ids: this.ids() } : message
      const problem = this.run({ ...event, seat: this.seat })
      if (problem) return this.tell({ type: 'refused', problem })
    }
    this.show()
  }
  tell(message: ServerMessage2048) {
    this.socket?.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }))
  }
  show() {
    if (this.slow) return
    this.tell({ type: 'view', ...viewFor2048(this.state, this.seat, Date.now()) })
  }
  /** Something another player or the clock did. */
  other(event: RoomEvent2048) {
    act(() => {
      this.run(event)
      this.show()
    })
  }
  /** Lets the current phase end now. */
  due() {
    act(() => {
      if ('until' in this.state.phase) this.state.phase.until = Date.now()
      this.run({ type: 'tick' })
      this.show()
    })
  }
  board(seat: number) {
    const board = this.state.boards.at(-1)?.[seat]
    if (!board) throw new Error('No board')
    return board
  }
  /** Lets someone else play on, up to `most` moves. */
  play(seat: number, most = Number.POSITIVE_INFINITY) {
    const { id, ...start } = this.board(seat)
    let board = { cells: start.cells, score: start.score, n: start.n }
    let moves = ''
    while (moves.length < most && canMove2048(board.cells)) {
      for (const move of 'dlru') {
        const after = play2048(id, board, move)
        if (after.n === board.n) continue
        board = after
        moves += move
        break
      }
    }
    const round = 'round' in this.state.phase ? this.state.phase.round : 0
    for (let i = 0; i < moves.length; i += 500) {
      const { n, score } = this.board(seat)
      this.other({ type: 'moves', seat, round, from: n, score, moves: moves.slice(i, i + 500) })
    }
  }
}

let room: LocalRoom
class FakeSocket extends EventTarget {
  static OPEN = 1
  readyState = 1
  constructor() {
    super()
    room.socket = this
    queueMicrotask(() => act(() => void this.dispatchEvent(new Event('open'))))
  }
  send(text: string) {
    if (text !== 'ping') room.hear(JSON.parse(text))
  }
  close() {
    this.readyState = 3
  }
}

beforeEach(() => {
  setAccount(null)
  changeSettings({ motion: 'off', pad: 'off' })
  localStorage.setItem('player-name', 'Ana')
  vi.stubGlobal('WebSocket', FakeSocket)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function open(path = PATH) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <QueryClientProvider client={createQueryClient({ retryDelay: 0 })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

async function started(config: RoomConfig2048 = LONG, games = 0) {
  room = new LocalRoom(config)
  room.games = games
  const router = await open()
  await screen.findByText(CODE)
  room.other({ type: 'join', token: 'b', name: 'Ben' })
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  room.due()
  await screen.findByRole('group', { name: 'Board' })
  await act(async () => {})
  const { cells, score, n } = room.board(0)
  shown = { cells, score, n }
  return router
}

const KEYS = { u: 'ArrowUp', r: 'ArrowRight', d: 'ArrowDown', l: 'ArrowLeft' } as const
const press = (move: string) =>
  fireEvent.keyDown(document.body, { key: KEYS[move as keyof typeof KEYS] })
/** Presses keys until the board has moved this often. */
function move(times: number) {
  const { id } = room.board(0)
  let board = shown
  for (let made = 0; made < times; made++) {
    for (const key of 'dlru') {
      const after = play2048(id, board, key)
      if (after.n === board.n) continue
      board = after
      press(key)
      break
    }
  }
  shown = board
  return board
}
let shown = { cells: [] as readonly number[], score: 0, n: 0 }
const scoreShown = () => screen.getByText('Score').nextElementSibling?.textContent
const text = (score: number) => score.toLocaleString('en')

describe('playing in a room', () => {
  it('moves at once and sends lots, the first one without waiting', async () => {
    await started()
    const board = move(1)
    await waitFor(() => expect(room.lots).toHaveLength(1))
    expect(room.board(0).n).toBe(1)
    expect(board.n).toBe(1)
    const after = move(20)
    expect(scoreShown()).toBe(text(after.score))
    expect(room.lots).toHaveLength(1)
    act(() => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      document.dispatchEvent(new Event('visibilitychange'))
    })
    vi.restoreAllMocks()
    expect(room.lots).toHaveLength(2)
    expect(room.board(0)).toMatchObject({ n: after.n, score: after.score })
  })

  it('goes on without a connection, and sends the rest after it', async () => {
    await started()
    move(1)
    await waitFor(() => expect(room.board(0).n).toBe(1))
    act(() => void room.socket?.dispatchEvent(new Event('close')))
    expect(screen.getByRole('alert').textContent).toMatch(/^Connection lost/)
    const after = move(15)
    expect(scoreShown()).toBe(text(after.score))
    expect(screen.getByText(/^Play on/)).toBeTruthy()
    expect(room.lots).toHaveLength(1)
    await waitFor(() => expect(room.board(0).n).toBe(16))
    expect(scoreShown()).toBe(text(after.score))
  })

  it('takes the board of the room when another device has gone on', async () => {
    await started()
    move(1)
    await waitFor(() => expect(room.board(0).n).toBe(1))
    room.slow = true
    move(5)
    room.slow = false
    room.play(0, 30)
    expect(scoreShown()).toBe(text(room.board(0).score))
    expect(room.board(0).n).toBe(31)
    await act(async () => {})
    expect(room.lots.length).toBeLessThanOrEqual(2)
  })

  it('wins a race the moment the tile is made', async () => {
    // With the first number, these keys come only to 64.
    await started(RACE, 1)
    for (let i = 0; i < 300 && room.state.phase.name === 'playing'; i++) {
      move(1)
      if (Math.max(...shown.cells) >= 7) break
    }
    expect(await screen.findByRole('heading', { name: 'Ana wins' })).toBeTruthy()
    expect(room.board(0).state).toBe('made')
  })

  it('stops with the clock, and sends what is left', async () => {
    await started(TIME)
    const after = move(10)
    act(() => {
      const { phase } = room.state
      if (phase.name === 'playing') phase.until = Date.now() + 30
      room.show()
    })
    await screen.findByText('The round is over. Counting')
    await waitFor(() => expect(room.board(0).n).toBe(after.n))
    press('u')
    press('d')
    expect(scoreShown()).toBe(text(after.score))
    while (room.state.phase.name !== 'reveal') room.due()
    expect(await screen.findByRole('heading', { name: 'Ana wins the round' })).toBeTruthy()
    expect(screen.getByText(/^Next round in/)).toBeTruthy()
    expect(screen.getByRole('table', { name: 'Standings' })).toBeTruthy()
  })
})

describe('the others', () => {
  it('are there with name, score and highest tile', async () => {
    await started()
    room.play(1, 30)
    const item = within(screen.getByRole('list', { name: 'Other players' })).getByRole('listitem')
    expect(item.textContent).toContain(`Ben${text(room.board(1).score)}`)
    expect(item.textContent).toMatch(/highest tile \d+$/)
  })

  it('can be watched once the own board is done, one of them large', async () => {
    await started()
    room.other({ type: 'join', token: 'c', name: 'Cleo' })
    room.play(0)
    expect(await screen.findByText(/^You: no moves left/)).toBeTruthy()
    const list = screen.getByRole('list', { name: 'Boards to watch' })
    const you = within(list).getByRole('button', { name: /^You/ })
    expect(you.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(you)
    expect(you.getAttribute('aria-pressed')).toBe('true')
  })

  it('are all that someone sees who comes late, until the next round', async () => {
    room = new LocalRoom(TIME)
    for (const name of ['Ben', 'Cleo']) room.run({ type: 'join', token: name, name })
    room.run({ type: 'start', seat: 0, ids: room.ids() })
    if ('until' in room.state.phase) room.state.phase.until = Date.now()
    room.run({ type: 'tick' })
    await open()
    expect(await screen.findByText('You are watching, and play from the next round')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Players' }))
    fireEvent.click(screen.getByRole('button', { name: 'Only watch' }))
    expect(room.state.players[2]?.watching).toBe(true)
    expect(screen.getByText('You are watching')).toBeTruthy()
  })
})

describe('leaving and coming back', () => {
  it('asks first, and keeps the game for later', async () => {
    const router = await started()
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    fireEvent.click(screen.getByRole('button', { name: 'Come back later' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/2048/rooms'))
    expect(room.board(0).state).toBe('open')
    expect(openRooms().map(({ code }) => code)).toEqual([CODE])
    const link = await screen.findByRole('link', { name: `Go on, room ${CODE}` })
    fireEvent.click(link)
    expect(await screen.findByRole('group', { name: 'Board' })).toBeTruthy()
  })

  it('sends the last moves on the way out', async () => {
    const router = await started()
    move(1)
    await waitFor(() => expect(room.board(0).n).toBe(1))
    move(12)
    expect(room.board(0).n).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    fireEvent.click(screen.getByRole('button', { name: 'Come back later' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/2048/rooms'))
    await waitFor(() => expect(room.board(0).n).toBe(13))
  })

  it('asks as well when only the own board is done', async () => {
    await started()
    room.play(0)
    fireEvent.click(await screen.findByRole('button', { name: 'Leave' }))
    expect(screen.getByRole('button', { name: 'Come back later' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Leave for good' })).toBeTruthy()
  })

  it.each(['elsewhere', 'old', 'locked'] as const)(
    'keeps a guest\'s game on the list after "%s"',
    async (reason) => {
      await started()
      act(() => room.tell({ type: 'end', reason }))
      expect(openRooms()).toHaveLength(1)
      act(() => room.tell({ type: 'end', reason: 'gone' }))
      expect(openRooms()).toHaveLength(0)
    },
  )

  it('does not go on with a board whose account was deleted elsewhere', async () => {
    await started()
    act(() => room.tell({ type: 'end', reason: 'left' }))
    expect(screen.getByRole('heading', { name: 'You left the room' })).toBeTruthy()
  })

  it('gives up for good', async () => {
    const router = await started()
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    fireEvent.click(screen.getByRole('button', { name: 'Give up' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/2048/rooms'))
    expect(room.state.boards[0]?.[0]?.state).toBe('quit')
    expect(openRooms()).toEqual([])
  })

  it('offers no later in a time game', async () => {
    await started(TIME)
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(screen.queryByRole('button', { name: 'Come back later' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Leave the game' })).toBeTruthy()
  })

  it('lets the host end a round that nobody moves in, and nobody earlier', async () => {
    await started({ mode: 'moves', moves: 100, rounds: 1 })
    room.play(0)
    expect(screen.queryByRole('button', { name: 'End the round' })).toBeNull()
    act(() => {
      for (const board of Object.values(room.state.boards[0] ?? {})) {
        board.movedAt = Date.now() - 600_000
      }
      room.show()
    })
    fireEvent.click(await screen.findByRole('button', { name: 'End the round' }))
    expect(room.state.phase.name).toBe('closing')
  })
})

describe('the way to a room', () => {
  it('goes to the right game from any code', async () => {
    room = new LocalRoom(LONG)
    const router = await open('/words/rooms')
    const box = await screen.findByLabelText('Have a code or a link?')
    fireEvent.change(box, { target: { value: `https://games.test/2048/r/${CODE}` } })
    fireEvent.click(screen.getByRole('button', { name: 'Join' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(PATH))
    await act(() => router.navigate('/2048/r/K7MPQ2'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/words/r/K7MPQ2'))
  })

  it('makes a room with the chosen settings', async () => {
    room = new LocalRoom(LONG)
    const fetch = vi.fn(async (_path: string, _init: RequestInit) =>
      Response.json({ code: CODE }, { status: 201 }),
    )
    vi.stubGlobal('fetch', fetch)
    const sent = () => JSON.parse(String(fetch.mock.calls.at(-1)?.[1].body))
    const router = await open('/2048/rooms')
    fireEvent.click(await screen.findByLabelText('Best score in time'))
    fireEvent.click(screen.getByLabelText('Other'))
    const minutes = screen.getByLabelText('1 to 60 minutes')
    const create = screen.getByRole('button', { name: 'Create room' })
    fireEvent.change(minutes, { target: { value: '61' } })
    fireEvent.submit(create.closest('form') as HTMLFormElement)
    expect(fetch).not.toHaveBeenCalled()
    fireEvent.change(minutes, { target: { value: '7' } })
    fireEvent.click(create)
    await waitFor(() => expect(router.state.location.pathname).toBe(PATH))
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/rooms/2048')
    expect(sent()).toEqual({ mode: 'time', minutes: 7, rounds: 1 })
  })

  it('lists the open games of an account', async () => {
    setAccount({ id: 'a', username: 'ana', name: 'Ana' })
    const you = {
      username: 'ana',
      name: 'Ana',
      points: 0,
      played: 0,
      won: 0,
      guesses: 0,
      streak: 0,
      roomsPlayed: 0,
      roomsWon: 0,
    }
    const circle: Circle = {
      you,
      friends: [],
      asked: [],
      waiting: [],
      declined: [],
      rooms: [],
      open: [
        { code: CODE, config: LONG, players: 2, decided: false, names: ['Ben'] },
        { code: 'ABCDEFG', config: RACE, players: 3, decided: true, names: [] },
      ],
      showRooms: true,
    }
    vi.stubGlobal('fetch', async (path: string) =>
      path === '/api/friends' ? Response.json(circle) : Response.json({ rev: 0, games: '' }),
    )
    await open('/2048/rooms')
    expect(await screen.findByText('Long game, until everyone is stuck')).toBeTruthy()
    expect(screen.getByText('with Ben')).toBeTruthy()
    expect(screen.getByText('Over, 3 players')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'See the results, room ABCDEFG' })).toBeTruthy()
    setAccount(null)
  })
})
