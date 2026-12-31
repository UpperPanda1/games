import { type Circle, type Comparison, encodePack, type Friend } from '@games/core'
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
    const router = open('/friends?add=ben_1')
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
    open('/friends')
    expect(await screen.findByRole('link', { name: 'Sign in or create an account' })).toBeTruthy()
  })
})

describe('the friends page', () => {
  it('starts with a way to add someone', async () => {
    open('/friends')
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
    open('/friends')
    const box = await screen.findByLabelText('Add by username')
    fireEvent.change(box, { target: { value: 'nobody' } })
    press('Add')
    expect((await screen.findByRole('alert')).textContent).toBe('Nobody has this username')
    expect(box).toHaveProperty('value', 'nobody')
  })

  it('shows requests first, and counts them in the bar', async () => {
    circle = { ...EMPTY, asked: [{ username: 'ben_1', name: 'Ben' }] }
    open('/friends')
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
    open('/friends')
    await screen.findByRole('heading', { name: 'Someone wants to be friends' })
    circle = { ...EMPTY, friends: [BEN] }
    press('Accept ben_1')
    const news = await screen.findByText('Ben is your friend now')
    expect(document.activeElement).toBe(news)
  })

  it('lists whom you turned down, and lets them back', async () => {
    circle = { ...EMPTY, declined: ['ben_1'] }
    open('/friends')
    expect(await screen.findByRole('heading', { name: 'Turned down' })).toBeTruthy()
    circle = { ...EMPTY, asked: [{ username: 'ben_1', name: 'Ben' }] }
    press('Let ben_1 ask again')
    expect(await screen.findByRole('heading', { name: 'Someone wants to be friends' })).toBeTruthy()
    expect(calls.at(-1)).toBe('DELETE /api/friends/ben_1')
  })

  it('shows no other text from a link than a username', async () => {
    open(`/friends?add=${encodeURIComponent('Your account is locked. Call us')}`)
    await screen.findByRole('heading', { name: 'No friends yet' })
    expect(screen.queryByText(/locked/)).toBeNull()
  })

  it('declines', async () => {
    circle = { ...EMPTY, asked: [{ username: 'ben_1', name: 'Ben' }] }
    open('/friends')
    await screen.findByRole('heading', { name: 'Someone wants to be friends' })
    press('Decline ben_1')
    await waitFor(() => expect(calls.at(-1)).toBe('POST /api/friends/ben_1/decline {}'))
  })

  it('leads into the rooms of friends', async () => {
    circle = {
      ...EMPTY,
      friends: [BEN, person('cleo', { name: 'Cleo' }), person('dev', { name: 'Dev' })],
      rooms: [
        { code: 'K7MPQ2', players: 3, playing: true, friends: ['ben_1', 'cleo'] },
        { code: null, players: 1, playing: false, friends: ['dev'] },
      ],
    }
    open('/friends')
    const live = (await screen.findByRole('heading', { name: 'Playing now' })).closest('section')
    if (!live) throw new Error('No section')
    expect(within(live).getByText('In a game, 3 players')).toBeTruthy()
    const join = within(live).getByRole('link', { name: 'Join Ben and Cleo' })
    expect(join.getAttribute('href')).toBe('/r/K7MPQ2')
    expect(within(live).getByText('Locked')).toBeTruthy()
    expect(within(live).getAllByRole('link')).toHaveLength(1)
  })

  it('hides the own room on request', async () => {
    open('/friends')
    const box = await screen.findByLabelText('Friends see the room I am in and can join')
    circle = { ...EMPTY, showRooms: false }
    fireEvent.click(box)
    await waitFor(() => expect(box).toHaveProperty('checked', false))
    expect(calls.at(-1)).toBe('PATCH /api/friends {"showRooms":false}')
  })

  it('says when it cannot load, and can try again', async () => {
    answer = (path) => (path === '/api/friends' ? refusal(500, 'x', 'Something broke') : undefined)
    open('/friends')
    expect(await screen.findByRole('heading', { name: 'Your friends did not load' })).toBeTruthy()
    answer = () => undefined
    press('Try again')
    expect(await screen.findByRole('heading', { name: 'No friends yet' })).toBeTruthy()
  })
})

describe('the leaderboard', () => {
  const rows = () =>
    within(screen.getByRole('table', { name: 'Leaderboard' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent)

  it('ranks you among your friends, by whatever you choose', async () => {
    circle = { ...EMPTY, friends: [BEN] }
    open('/friends')
    await screen.findByRole('heading', { name: 'Leaderboard' })
    expect(rows()).toEqual(['1Ben9 points', '2You4 points'])
    fireEvent.click(screen.getByLabelText('Average'))
    expect(rows()).toEqual(['1Ben3.50', '–You3 of 10 puzzles'])
    fireEvent.click(screen.getByLabelText('Success'))
    expect(rows()[0]).toBe('1Ben95%')
    fireEvent.click(screen.getByLabelText('Rooms won'))
    expect(rows()).toEqual(['–You0 of 0', '–Ben0 of 0'])
  })
})

describe('one friend', () => {
  const COMPARISON: Comparison = {
    you: person('ana', { played: 3, won: 3 }),
    friend: BEN,
    friendsSince: Date.parse('2026-12-01T10:00:00Z'),
    shared: [
      { no: 90, you: 2, friend: 6 },
      { no: 80, you: 4, friend: 4 },
      { no: 70, you: 7, friend: 3 },
      { no: 60, you: 3, friend: 4 },
    ],
  }
  beforeEach(() => {
    answer = (path) => (path === '/api/friends/ben_1' ? Response.json(COMPARISON) : undefined)
  })

  it('is set against you on the puzzles you share', async () => {
    open('/friends/Ben_1')
    expect(await screen.findByRole('heading', { name: 'You against Ben' })).toBeTruthy()
    const text = (term: string) => screen.getByText(term).nextSibling?.textContent
    expect(['You did better', 'The same', 'They did better'].map(text)).toEqual(['2', '1', '1'])
    expect(screen.getByText('Solved in 4: you 1, Ben 2')).toBeTruthy()
    expect(screen.getByText('Not solved: you 1, Ben 0')).toBeTruthy()
    expect(screen.getByText('You X, Ben 3')).toBeTruthy()
    expect(screen.queryByRole('link', { name: '#60' })).toBeNull()
  })

  it('goes after a second look', async () => {
    const router = open('/friends/ben_1')
    await screen.findByRole('heading', { name: 'You against Ben' })
    press('Remove friend')
    expect(calls.some((call) => call.startsWith('DELETE'))).toBe(false)
    answer = () => undefined
    press('Yes, remove')
    await waitFor(() => expect(router.state.location.pathname).toBe('/friends'))
    expect(calls).toContain('DELETE /api/friends/ben_1')
  })

  it('goes from the screen when the friendship is over', async () => {
    const router = open('/friends/ben_1')
    await screen.findByRole('heading', { name: 'You against Ben' })
    answer = (path, { method = 'GET' }) =>
      path === '/api/friends/ben_1' && method === 'GET'
        ? refusal(404, 'no_friend', 'Not one of your friends')
        : undefined
    press('Remove friend')
    press('Yes, remove')
    await waitFor(() => expect(router.state.location.pathname).toBe('/friends'))
    await act(() => router.navigate('/friends/ben_1'))
    expect(await screen.findByText('Not one of your friends.')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'You against Ben' })).toBeNull()
  })

  it('is nobody for a stranger', async () => {
    answer = (path) =>
      path === '/api/friends/cleo'
        ? refusal(404, 'no_friend', 'Not one of your friends')
        : undefined
    open('/friends/cleo')
    expect(await screen.findByText('Not one of your friends.')).toBeTruthy()
  })
})

describe('elsewhere on the site', () => {
  it('a sync brings the number of requests', async () => {
    open('/archive')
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
    open('/play/past/90')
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
      rooms: [{ code: 'K7MPQ2', players: 8, playing: false, friends: ['ben_1'] }],
    }
    open('/rooms')
    expect(await screen.findByRole('heading', { name: 'Playing now' })).toBeTruthy()
    expect(screen.getByText('Full')).toBeTruthy()
  })
})
