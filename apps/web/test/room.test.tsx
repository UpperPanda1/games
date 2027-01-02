import {
  type Circle,
  type ClientMessage,
  createRoom,
  type PlayerAccount,
  type RoomEvent,
  type RoomState,
  type ServerMessage,
  seatFor,
  step,
  viewFor,
} from '@games/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../src/app/routes.tsx'
import { setAccount } from '../src/lib/account.ts'

const WORDS = ['zebra', 'mango', 'tulip'].map((answer, i) => ({ answer, no: 100 + i }))
const FIGURES = {
  points: 0,
  played: 0,
  won: 0,
  guesses: 0,
  streak: 0,
  roomsPlayed: 0,
  roomsWon: 0,
}
const accepted = { has: (word: string) => word !== 'aahed' }

/** The room's real rules, with the network and the storage left out. */
class LocalRoom {
  state: RoomState = createRoom({ words: 'past', rounds: 3, seconds: 180, hard: false }, Date.now())
  socket: FakeSocket | null = null
  seat = -1
  /** The session of this browser. */
  account: PlayerAccount | null = null
  /** While true, answers wait, as they do on a slow network. */
  slow = false

  run(event: RoomEvent) {
    const { state, problem } = step(this.state, event, Date.now(), accepted)
    this.state = state
    return problem
  }
  hear(message: ClientMessage) {
    if (message.type === 'hello') {
      this.run({
        type: 'join',
        token: message.token,
        name: message.name,
        account: this.account,
      })
      this.seat = seatFor(this.state, message) ?? -1
    } else {
      const event = message.type === 'start' ? { ...message, words: WORDS } : message
      const problem = this.run({ ...event, seat: this.seat })
      if (problem) return this.tell({ type: 'refused', problem })
    }
    this.show()
  }
  tell(message: ServerMessage) {
    this.socket?.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }))
  }
  show() {
    if (this.slow) return
    this.tell({ type: 'view', ...viewFor(this.state, this.seat, Date.now()) })
  }
  /** Something another player or the clock did. */
  other(event: RoomEvent) {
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
  room = new LocalRoom()
  vi.stubGlobal('WebSocket', FakeSocket)
})
afterEach(() => vi.unstubAllGlobals())

async function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}
const guess = (word: string) => {
  for (const key of [...word, 'Enter']) fireEvent.keyDown(window, { key })
}

describe('joining by link', () => {
  it('asks for a name once, then opens the lobby', async () => {
    await open('/words/r/k7mpq2')
    fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: ' Ana ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Join' }))
    expect(await screen.findByText('K7MPQ2')).toBeTruthy()
    expect(screen.getByText('Ana')).toBeTruthy()
    expect(screen.getByText('you, host')).toBeTruthy()
    expect(localStorage.getItem('player-name')).toBe('Ana')
  })

  it.each(['K7MPQ', 'K7MPQ0', 'IIIIII', 'K7MPQ2ZZ'])('knows that %s is no code', async (code) => {
    localStorage.setItem('player-name', 'Ana')
    await open(`/words/r/${code}`)
    expect(await screen.findByRole('heading', { name: 'This room is closed' })).toBeTruthy()
    expect(room.socket).toBeNull()
  })

  it('cannot start alone', async () => {
    localStorage.setItem('player-name', 'Ana')
    await open('/words/r/K7MPQ2')
    expect(await screen.findByRole('button', { name: 'Start' })).toHaveProperty('disabled', true)
    room.other({ type: 'join', token: 'b', name: 'Ben' })
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', false)
  })

  it.each([
    ['gone', 'This room is closed'],
    ['full', 'Room is full'],
    ['elsewhere', 'Open in another tab'],
    ['old', 'There is a newer version'],
    ['locked', 'This room is locked'],
    ['removed', 'You are not in this room any more'],
  ] as const)('explains the ending "%s"', async (reason, title) => {
    localStorage.setItem('player-name', 'Ana')
    await open('/words/r/K7MPQ2')
    await screen.findByText('K7MPQ2')
    act(() => room.tell({ type: 'end', reason }))
    expect(screen.getByRole('heading', { name: title })).toBeTruthy()
  })
})

describe('a game', () => {
  async function started() {
    localStorage.setItem('player-name', 'Ana')
    await open('/words/r/K7MPQ2')
    await screen.findByText('K7MPQ2')
    room.other({ type: 'join', token: 'b', name: 'Ben' })
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByText('First word in')).toBeTruthy()
    room.due()
    await screen.findByRole('group', { name: 'Keyboard' })
  }
  const ben = (word: string, index: number) =>
    room.other({ type: 'guess', seat: 1, round: 0, index, word })

  it('runs from the countdown to the results and again', async () => {
    await started()
    const others = screen.getByRole('list', { name: 'Other players' })
    ben('crane', 0)
    expect(within(others).getByText('1 of 6 guesses')).toBeTruthy()

    guess('zebra')
    expect(await screen.findByRole('heading', { name: 'Solved in 1' })).toBeTruthy()
    expect(screen.queryByText(/The word was/)).toBeNull()

    ben('zebra', 1)
    expect(screen.getByText('ZEBRA')).toBeTruthy()
    expect(screen.getByText('#100, 27 September 2021')).toBeTruthy()
    expect(screen.getByRole('img', { name: /^Guess 1: C not in word/ })).toBeTruthy()

    for (let i = 0; i < 5; i++) room.due()
    expect(screen.getByRole('heading', { name: 'Ana wins' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }))
    expect(screen.getByText('First word in')).toBeTruthy()
  })

  it('shows a refusal from the room and keeps the letters', async () => {
    await started()
    guess('aahed')
    expect(await screen.findByText('Not in the word list')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Typed: A A H E D' })).toBeTruthy()
  })

  it('tells the result of a guess at once when the next one follows quickly', async () => {
    await started()
    guess('crane')
    guess('mango')
    expect(screen.getByText(/^Guess 1: C not in word/)).toBeTruthy()
    expect(await screen.findByText(/^Guess 2: M not in word/)).toBeTruthy()
  })

  it('forgets a refusal when the game moves on', async () => {
    await started()
    guess('aahed')
    await screen.findByText('Not in the word list')
    room.due()
    expect(screen.queryByText('Not in the word list')).toBeNull()
    room.due()
    expect(screen.queryByText('Not in the word list')).toBeNull()
    expect(document.querySelectorAll('.shake')).toHaveLength(0)
  })

  it('takes the next letters while a guess is still on its way', async () => {
    await started()
    room.slow = true
    guess('crane')
    for (const key of 'moi') fireEvent.keyDown(window, { key })
    expect(screen.getByRole('img', { name: 'Typed: C R A N E' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Typed: M O I' })).toBeTruthy()

    room.slow = false
    act(() => room.show())
    expect(screen.getByRole('img', { name: /^Guess 1: C not in word/ })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Typed: M O I' })).toBeTruthy()
  })

  it('gives a guess back when the connection drops before the answer', async () => {
    await started()
    room.slow = true
    guess('crane')
    for (const key of 'mo') fireEvent.keyDown(window, { key })
    act(() => void room.socket?.dispatchEvent(new Event('close')))
    expect(screen.getByRole('img', { name: 'Typed: C R A N E' })).toBeTruthy()
    expect(screen.getAllByRole('img', { name: 'Empty row' })).toHaveLength(5)
  })

  it('starts each round with empty tiles', async () => {
    await started()
    for (const key of 'cra') fireEvent.keyDown(window, { key })
    room.due()
    room.due()
    expect(screen.getAllByRole('img', { name: 'Empty row' })).toHaveLength(6)
  })

  it('keeps the board and says so when the connection drops', async () => {
    await started()
    guess('crane')
    act(() => void room.socket?.dispatchEvent(new Event('close')))
    expect(screen.getByRole('alert').textContent).toMatch(/^Connection lost/)
    expect(screen.getByRole('img', { name: /^Guess 1/ })).toBeTruthy()
  })

  it('leaves for good with the button', async () => {
    await started()
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(await screen.findByRole('heading', { name: 'Rooms' })).toBeTruthy()
    expect(room.state.players[0]?.goneAt).toBe(0)
  })
})

describe('the host in charge', () => {
  async function lobby() {
    localStorage.setItem('player-name', 'Ana')
    await open('/words/r/K7MPQ2')
    await screen.findByText('K7MPQ2')
    room.other({ type: 'join', token: 'b', name: 'Ben' })
  }

  it('removes someone after a second look', async () => {
    await lobby()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ben' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
    expect(screen.getByText('Ben')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ben' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove for good' }))
    expect(screen.queryByText('Ben')).toBeNull()
    expect(room.state.removed).toEqual(['b'])
    expect(screen.queryByRole('button', { name: 'Remove Ana' })).toBeNull()
  })

  it('locks and unlocks the room', async () => {
    await lobby()
    fireEvent.click(screen.getByRole('button', { name: 'Lock room' }))
    expect(room.state.locked).toBe(true)
    expect(screen.getByText('Locked. Nobody new can join.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Unlock room' }))
    expect(room.state.locked).toBe(false)
  })

  it('has the same list during a game, and typing there does not reach the board', async () => {
    await lobby()
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    room.due()
    fireEvent.click(await screen.findByRole('button', { name: 'Players' }))
    const sheet = screen.getByRole('dialog', { name: 'Players in room K7MPQ2' })
    fireEvent.keyDown(within(sheet).getByRole('button', { name: 'Close' }), { key: 'x' })
    expect(screen.queryByRole('img', { name: 'Typed: X' })).toBeNull()
    fireEvent.click(within(sheet).getByRole('button', { name: 'Remove Ben' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Remove for good' }))
    expect(within(sheet).queryByText('Ben')).toBeNull()
  })

  it('is out of reach for the others, who see that the room is locked', async () => {
    room.run({ type: 'join', token: 'b', name: 'Ben' })
    await lobby()
    expect(screen.queryByRole('button', { name: /^Remove|^Lock/ })).toBeNull()
    room.other({ type: 'lock', seat: 0, locked: true })
    expect(screen.getByText('The host has locked the room.')).toBeTruthy()
  })
})

describe('players with an account', () => {
  const circle = (more: Partial<Circle> = {}): Circle => ({
    you: { ...FIGURES, username: 'ana', name: 'Ana' },
    friends: [{ ...FIGURES, username: 'cleo_1', name: 'Cleo' }],
    asked: [],
    waiting: [],
    rooms: [],
    open: [],
    declined: [],
    showRooms: true,
    ...more,
  })

  it('can become friends in the room', async () => {
    setAccount({ id: 'a', username: 'ana', name: 'Ana' })
    let now = circle()
    const fetch = vi.fn(async (_path: string, _init?: RequestInit) => Response.json(now))
    vi.stubGlobal('fetch', fetch)
    room.account = { id: 'a', username: 'ana' }
    await open('/words/r/K7MPQ2')
    await screen.findByText('K7MPQ2')
    const join = (name: string) =>
      room.other({
        type: 'join',
        token: name,
        name,
        account: { id: name, username: `${name.toLowerCase()}_1` },
      })
    join('Ben')
    join('Cleo')
    room.other({ type: 'join', token: 'g', name: 'Guest' })
    expect(await screen.findByText(/^Your friends see this room/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /as a friend$/ })).toHaveLength(1)
    now = circle({ waiting: ['ben_1'] })
    fireEvent.click(screen.getByRole('button', { name: 'Add Ben as a friend' }))
    expect(await screen.findByText('Asked')).toBeTruthy()
    expect(fetch.mock.calls.at(-1)?.[1]?.body).toBe('{"username":"ben_1"}')
    setAccount(null)
  })
})

describe('the rooms page', () => {
  it('creates a room with the chosen settings and opens it', async () => {
    const fetch = vi.fn(async (_path: string, _init: RequestInit) =>
      Response.json({ code: 'K7MPQ2' }, { status: 201 }),
    )
    vi.stubGlobal('fetch', fetch)
    const router = await open('/words/rooms')
    fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Ana' } })
    fireEvent.click(screen.getByLabelText('Harder words'))
    fireEvent.click(screen.getByLabelText('7'))
    fireEvent.click(screen.getByRole('button', { name: 'Create room' }))
    expect(await screen.findByText('K7MPQ2')).toBeTruthy()
    expect(router.state.location.pathname).toBe('/words/r/K7MPQ2')
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1].body))).toEqual({
      words: 'spicy',
      rounds: 7,
      seconds: 180,
      hard: false,
    })
  })

  it('shows why a room could not be made', async () => {
    const body = { error: { code: 'slow_down', message: 'Too many new rooms' } }
    vi.stubGlobal('fetch', async () => Response.json(body, { status: 429 }))
    localStorage.setItem('player-name', 'Ana')
    await open('/words/rooms')
    fireEvent.click(await screen.findByRole('button', { name: 'Create room' }))
    expect(await screen.findByText('Too many new rooms')).toBeTruthy()
  })

  it('joins from a code or a whole link', async () => {
    localStorage.setItem('player-name', 'Ana')
    const router = await open('/words/rooms')
    const box = await screen.findByLabelText('Have a code or a link?')
    fireEvent.change(box, { target: { value: 'https://games.test/r/k7mpq2/?ref=chat' } })
    fireEvent.click(screen.getByRole('button', { name: 'Join' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/words/r/K7MPQ2'))
  })
})
