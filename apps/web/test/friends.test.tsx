import { type Circle, encodePack, type Friend } from '@games/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../src/app/routes.tsx'
import { setAccount } from '../src/lib/account.ts'
import { saveGame } from '../src/lib/games.ts'
import { createQueryClient } from '../src/lib/queries.ts'
import { syncGames } from '../src/lib/sync.ts'

const person = (username: string, more: Partial<Friend> = {}): Friend => ({
  username,
  name: username,
  points: 0,
  played: 0,
  won: 0,
  guesses: 0,
  streak: 0,
  roomsPlayed: 0,
  roomsWon: 0,
  ...more,
})
const BEN = person('ben_1', { name: 'Ben', points: 9, played: 20, won: 19, guesses: 70 })
const EMPTY: Circle = {
  you: person('ana', { points: 4, played: 3, won: 3 }),
  friends: [],
  asked: [],
  waiting: [],
  rooms: [],
  open: [],
  declined: [],
  showRooms: true,
}

let circle: Circle
let calls: string[]
let answer: (path: string, init: RequestInit) => Response | undefined

beforeEach(() => {
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
  setAccount({ id: 'a', username: 'ana', name: 'Ana' })
  circle = EMPTY
  calls = []
  answer = () => undefined
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      if (path.startsWith('/api/friends')) calls.push([method, path, init.body].join(' ').trim())
      const own = answer(path, init)
      if (own) return own
      if (path === '/api/friends') return Response.json(circle)
      if (path.startsWith('/api/friends/')) return Response.json(circle)
      if (path.startsWith('/api/sync')) return Response.json({ rev: 0, games: '', asked: 2 })
      return new Response(encodePack(Array(300).fill('zebra')))
    }),
  )
})

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <QueryClientProvider client={createQueryClient({ retryDelay: 0 })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}
const refusal = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status })
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

describe('without an account', () => {
  it('says what friends are for, and comes back here after signing in', async () => {
    setAccount(null)
    const router = open('/words/friends?add=ben_1')
    expect(await screen.findByRole('heading', { name: 'ben_1 wants to be friends' })).toBeTruthy()
    expect(calls).toEqual([])
    fireEvent.click(screen.getByRole('link', { name: 'Sign in or create an account' }))
    act(() => setAccount({ id: 'a', username: 'ana', name: 'Ana' }))
    fireEvent.click(await screen.findByRole('link', { name: 'Go on to your friends' }))
    await waitFor(() => expect(router.state.location.search).toBe('?add=ben_1'))
    expect(await screen.findByRole('heading', { name: 'Add ben_1 as a friend?' })).toBeTruthy()
  })

  it('asks to sign in again when the session is over', async () => {
    answer = (path) => (path === '/api/friends' ? refusal(401, 'signed_out', 'Sign in') : undefined)
    open('/words/friends')
    expect(await screen.findByRole('link', { name: 'Sign in or create an account' })).toBeTruthy()
  })
})

describe('the friends page', () => {
  it('starts with a way to add someone', async () => {
    open('/words/friends')
    expect(await screen.findByRole('heading', { name: 'No friends yet' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Playing now' })).toBeNull()
    circle = { ...EMPTY, waiting: ['ben_1'] }
    fireEvent.change(screen.getByLabelText('Add by username'), { target: { value: ' Ben_1 ' } })
    press('Add')
    expect(await screen.findByText('Asked ben_1')).toBeTruthy()
    expect(calls.at(-1)).toBe('POST /api/friends {"username":"ben_1"}')
    press('Take back the request to ben_1')
    await waitFor(() => expect(calls.at(-1)).toBe('DELETE /api/friends/ben_1'))
  })

  it('says why someone could not be added, and keeps the name', async () => {
    answer = (_, { method }) =>
      method === 'POST' ? refusal(404, 'no_player', 'Nobody has this username') : undefined
    open('/words/friends')
    const box = await screen.findByLabelText('Add by username')
    fireEvent.change(box, { target: { value: 'nobody' } })
    press('Add')
    expect((await screen.findByRole('alert')).textContent).toBe('Nobody has this username')
    expect(box).toHaveProperty('value', 'nobody')
  })

  it('shows requests first, and counts them in the bar', async () => {
    circle = { ...EMPTY, asked: [{ username: 'ben_1', name: 'Ben' }] }
    open('/words/friends')
    expect(await screen.findByRole('heading', { name: 'Someone wants to be friends' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /^Friends\s*1 waiting for an answer$/ })).toBeTruthy()
    circle = { ...EMPTY, friends: [BEN] }
    press('Accept ben_1')
    expect(await screen.findByRole('heading', { name: 'Friends, 1' })).toBeTruthy()
    expect(calls.at(-1)).toBe('POST /api/friends {"username":"ben_1"}')
    expect(screen.queryByText(/waiting for an answer/)).toBeNull()
  })

  it('says what became of a request, where the focus goes too', async () => {
    circle = { ...EMPTY, asked: [{ username: 'ben_1', name: 'Ben' }] }
    open('/words/friends')
    await screen.findByRole('heading', { name: 'Someone wants to be friends' })
    circle = { ...EMPTY, friends: [BEN] }
    press('Accept ben_1')
    const news = await screen.findByText('Ben is your friend now')
    expect(document.activeElement).toBe(news)
  })

  it('lists whom you turned down, and lets them back', async () => {
    circle = { ...EMPTY, declined: ['ben_1'] }
    open('/words/friends')
    expect(await screen.findByRole('heading', { name: 'Turned down' })).toBeTruthy()
    circle = { ...EMPTY, asked: [{ username: 'ben_1', name: 'Ben' }] }
    press('Let ben_1 ask again')
    expect(await screen.findByRole('heading', { name: 'Someone wants to be friends' })).toBeTruthy()
    expect(calls.at(-1)).toBe('DELETE /api/friends/ben_1')
  })

  it('shows no other text from a link than a username', async () => {
    open(`/words/friends?add=${encodeURIComponent('Your account is locked. Call us')}`)
    await screen.findByRole('heading', { name: 'No friends yet' })
    expect(screen.queryByText(/locked/)).toBeNull()
  })

  it('declines', async () => {
    circle = { ...EMPTY, asked: [{ username: 'ben_1', name: 'Ben' }] }
    open('/words/friends')
    await screen.findByRole('heading', { name: 'Someone wants to be friends' })
    press('Decline ben_1')
    await waitFor(() => expect(calls.at(-1)).toBe('POST /api/friends/ben_1/decline {}'))
  })

  it('leads into the rooms of friends', async () => {
    circle = {
      ...EMPTY,
      friends: [BEN, person('cleo', { name: 'Cleo' }), person('dev', { name: 'Dev' })],
      rooms: [
        { code: 'K7MPQ2', game: 'words', players: 3, playing: true, friends: ['ben_1', 'cleo'] },
        { code: null, game: 'words', players: 1, playing: false, friends: ['dev'] },
      ],
    }
    open('/words/friends')
    const live = (await screen.findByRole('heading', { name: 'Playing now' })).closest('section')
    if (!live) throw new Error('No section')
    expect(within(live).getByText('Words, in a game, 3 people')).toBeTruthy()
    const join = within(live).getByRole('link', { name: 'Join Ben and Cleo' })
    expect(join.getAttribute('href')).toBe('/words/r/K7MPQ2')
    expect(within(live).getByText('Locked')).toBeTruthy()
    expect(within(live).getAllByRole('link')).toHaveLength(1)
  })

  it('hides the own room on request', async () => {
    open('/words/friends')
    const box = await screen.findByLabelText('Friends see the room I am in and can join')
    circle = { ...EMPTY, showRooms: false }
    fireEvent.click(box)
    await waitFor(() => expect(box).toHaveProperty('checked', false))
    expect(calls.at(-1)).toBe('PATCH /api/friends {"showRooms":false}')
  })

  it('says when it cannot load, and can try again', async () => {
    answer = (path) => (path === '/api/friends' ? refusal(500, 'x', 'Something broke') : undefined)
    open('/words/friends')
    expect(await screen.findByRole('heading', { name: 'Your friends did not load' })).toBeTruthy()
    answer = () => undefined
    press('Try again')
    expect(await screen.findByRole('heading', { name: 'No friends yet' })).toBeTruthy()
  })
})

describe('the leaderboard', () => {
  const board = () => screen.getByRole('table', { name: 'Leaderboard' })
  const rows = () =>
    within(board())
      .getAllByRole('row')
      .slice(1)
      .map((row) => [...row.children].map((cell) => cell.textContent).join(' | '))
  const sorted = () =>
    within(board())
      .getAllByRole('columnheader')
      .filter((header) => header.hasAttribute('aria-sort'))
      .map((header) => `${header.textContent} ${header.getAttribute('aria-sort')}`)
  const cleo = person('cleo', { points: 9, played: 10, won: 7, guesses: 30, streak: 4 })

  it('sets every figure of everyone side by side, and ranks by the one you choose', async () => {
    circle = { ...EMPTY, friends: [BEN, { ...cleo, roomsPlayed: 3, roomsWon: 2 }] }
    open('/words/friends')
    await screen.findByRole('heading', { name: 'Leaderboard' })
    expect(sorted()).toEqual(['This week descending'])
    expect(rows()).toEqual([
      '1 | Ben | 9 | 3.50 | 19 of 20 | 95% | 0 | 0',
      '1 | cleo | 9 | 3.00 | 7 of 10 | 70% | 4 | 2 of 3',
      '3 | You | 4 | – | 3 of 3 | – | 0 | 0',
    ])
    expect(screen.getByText(/A dash means fewer than 10 finished puzzles/)).toBeTruthy()

    press('Average')
    expect(sorted()).toEqual(['Average ascending'])
    expect(rows().map((row) => row.split(' | ', 2).join(' | '))).toEqual([
      '1 | cleo',
      '2 | Ben',
      ' | You',
    ])
    press('Rooms won')
    expect(rows().map((row) => row.split(' | ', 2).join(' | '))).toEqual([
      '1 | cleo',
      ' | You',
      ' | Ben',
    ])
  })
})

describe('without friends', () => {
  it('there is no board, only the way to get some', async () => {
    open('/words/friends')
    expect(await screen.findByRole('heading', { name: 'No friends yet' })).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('one friend', () => {
  beforeEach(() => {
    circle = { ...EMPTY, friends: [BEN] }
  })

  it('goes after a second look, from the list and the board', async () => {
    open('/words/friends')
    await screen.findByRole('button', { name: 'Remove Ben' })
    press('Remove Ben')
    expect(calls.some((call) => call.startsWith('DELETE'))).toBe(false)
    press('Keep')
    expect(document.activeElement?.textContent).toBe('Remove')
    press('Remove Ben')
    circle = EMPTY
    press('Yes, remove')
    expect(await screen.findByText('Ben is no longer your friend')).toBeTruthy()
    expect(calls).toContain('DELETE /api/friends/ben_1')
    expect(screen.queryByText('Ben')).toBeNull()
    expect(screen.getByRole('heading', { name: 'No friends yet' })).toBeTruthy()
  })

  it('stays when the server does not answer', async () => {
    answer = (_, { method }) => (method === 'DELETE' ? refusal(500, '', 'Broken') : undefined)
    open('/words/friends')
    await screen.findByRole('button', { name: 'Remove Ben' })
    press('Remove Ben')
    press('Yes, remove')
    expect((await screen.findByRole('alert')).textContent).toBe('Broken')
  })

  it('has no page any more, and an old link leads to everyone', async () => {
    const router = open('/words/friends/ben_1')
    await waitFor(() => expect(router.state.location.pathname).toBe('/words/friends'))
  })
})

describe('elsewhere on the site', () => {
  it('a sync brings the number of requests', async () => {
    open('/words/archive')
    await act(() => syncGames())
    expect(await screen.findByRole('link', { name: /^Friends\s*2 waiting/ })).toBeTruthy()
    act(() => setAccount(null))
    expect(screen.queryByText(/waiting for an answer/)).toBeNull()
  })

  it('a finished puzzle shows how friends did, once someone asks', async () => {
    saveGame(90, { guesses: ['zebra'], hard: false, finishedAt: 1 })
    answer = (path) =>
      path === '/api/friends/puzzles/90'
        ? Response.json([
            { username: 'ben_1', name: 'Ben', guesses: ['crane', 'zebra'] },
            { username: 'cleo', name: 'Cleo', guesses: Array(6).fill('crane') },
          ])
        : undefined
    open('/words/play/past/90')
    fireEvent.click(await screen.findByRole('button', { name: 'How friends did' }))
    const sheet = screen.getByRole('dialog', { name: 'Friends on #90' })
    expect(await within(sheet).findByText('Solved in 2')).toBeTruthy()
    expect(within(sheet).getByText('Missed')).toBeTruthy()
    expect(calls).toEqual(['GET /api/friends/puzzles/90'])
  })

  it('the rooms page shows friends who play', async () => {
    circle = {
      ...EMPTY,
      friends: [BEN],
      rooms: [{ code: 'K7MPQ2', game: 'words', players: 8, playing: false, friends: ['ben_1'] }],
    }
    open('/words/rooms')
    expect(await screen.findByRole('heading', { name: 'Playing now' })).toBeTruthy()
    expect(screen.getByText('Full')).toBeTruthy()
  })
})
