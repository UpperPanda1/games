import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GAME_2048, isIn, WORDS } from '../src/app/games.ts'
import { routes } from '../src/app/routes.tsx'
import { setAccount } from '../src/lib/account.ts'
import { createQueryClient } from '../src/lib/queries.ts'
import { startSync } from '../src/lib/sync.ts'
import { startSync2048 } from '../src/lib/sync-2048.ts'
import { updates } from '../src/lib/updates.ts'

const asked = vi.fn<(path: string) => Promise<Response>>()

beforeEach(() => {
  asked.mockReset()
  asked.mockImplementation(async () => Response.json({}, { status: 503 }))
  vi.stubGlobal('fetch', asked)
  localStorage.clear()
  setAccount(null)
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

describe('the landing page', () => {
  it('leads to each game at its own address', async () => {
    const router = open('/')
    expect(await screen.findByRole('heading', { name: 'Choose a game' })).toBeTruthy()
    const games = within(screen.getByRole('main')).getAllByRole('link')
    expect(games.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['WORDWord archive', '/words'],
      ['20482048', '/2048'],
    ])
    fireEvent.click(screen.getByRole('link', { name: '2048' }))
    expect(await screen.findByRole('group', { name: 'Board' })).toBeTruthy()
    expect(router.state.location.pathname).toBe('/2048')
  })

  it('asks the server for nothing, also with an account', async () => {
    window.history.replaceState(null, '', '/')
    setAccount({ id: 'a1', username: 'ana_b', name: 'ana_b' })
    const stops = [startSync(), startSync2048()]
    open('/')
    await screen.findByRole('heading', { name: 'Choose a game' })
    expect(asked).not.toHaveBeenCalled()
    for (const stop of stops) stop()
  })

  it('is one step away from each game', async () => {
    const router = open('/2048/stats')
    fireEvent.click(await screen.findByRole('button', { name: '2048, switch game' }))
    fireEvent.click(screen.getByRole('link', { name: 'All games' }))
    await screen.findByRole('heading', { name: 'Choose a game' })
    expect(router.state.location.pathname).toBe('/')
  })

  it('opens at its top, and the way back finds the place on the page before', async () => {
    const scrolled = vi.spyOn(window, 'scrollTo')
    const router = open('/words/settings')
    await screen.findByRole('heading', { name: 'Settings' })
    vi.stubGlobal('scrollY', 400)
    await act(() => router.navigate('/'))
    await screen.findByRole('heading', { name: 'Choose a game' })
    expect(scrolled).toHaveBeenLastCalledWith(0, 0)
    vi.stubGlobal('scrollY', 0)
    await act(() => router.navigate(-1))
    await screen.findByRole('heading', { name: 'Settings' })
    expect(scrolled).toHaveBeenLastCalledWith(0, 400)
    vi.restoreAllMocks()
  })

  it('offers a new version', async () => {
    vi.spyOn(updates, 'ready').mockReturnValue(true)
    const apply = vi.spyOn(updates, 'apply').mockResolvedValue()
    open('/')
    fireEvent.click(await screen.findByRole('button', { name: 'Reload' }))
    expect(apply).toHaveBeenCalled()
    vi.restoreAllMocks()
  })
})

describe('addresses from before the word game had its own', () => {
  it.each([
    ['/?m=2022-01&show=won', '/words/archive?m=2022-01&show=won'],
    ['/archive?m=2022-01', '/words/archive?m=2022-01'],
    ['/play/past/7', '/words/play/past/7'],
    ['/rooms', '/words/rooms'],
    ['/r/K7MPQ2', '/words/r/K7MPQ2'],
    ['/r/K7MPQ2Z', '/2048/r/K7MPQ2Z'],
    ['/friends?add=ben_1', '/words/friends?add=ben_1'],
    ['/friends/ben_1', '/words/friends'],
    ['/stats', '/words/stats'],
    ['/settings', '/words/settings'],
    ['/account', '/words/account'],
    ['/about?from=/play/past/62#report', '/words/about?from=/play/past/62#report'],
    ['/privacy', '/words/privacy'],
  ])('%s leads to %s', async (from, to) => {
    const router = open(from)
    await waitFor(() => {
      const { pathname, search, hash } = router.state.location
      expect(pathname + search + hash).toBe(to)
    })
    // No entry of its own, or the way back would lead here again and again.
    expect(router.state.historyAction).toBe('REPLACE')
  })

  // The router does not care about capitals, so nothing else may.
  it.each(['/Words/settings', '/Settings', '/2048/Settings'])(
    '%s belongs to its game too',
    async (path) => {
      open(path)
      await screen.findByRole('heading', { name: 'Settings' })
      const [here] = screen.getAllByRole('link', { current: 'page' })
      expect(here?.textContent).toBe('Settings')
      expect(isIn(path.startsWith('/2048') ? GAME_2048 : WORDS, '/WORDS/x')).toBe(
        !path.startsWith('/2048'),
      )
    },
  )

  it('an address that never was says so', async () => {
    open('/nothing')
    expect(await screen.findByRole('heading', { name: 'There is no such page' })).toBeTruthy()
  })
})

describe('pages of the word game', () => {
  it.each([
    '/words/archive',
    '/words/stats',
    '/words/friends',
    '/words/rooms',
    '/words/settings',
    '/words/account',
    '/words/about',
    '/words/privacy',
    '/words/play/past/5',
    '/words/nothing',
  ])('have only links that stay there: %s', async (path) => {
    localStorage.setItem('pack:past', `${Date.now()} ${'crane'.repeat(30)}`)
    open(path)
    await screen.findByRole('button', { name: 'Word archive, switch game' })
    await waitFor(() => expect(document.querySelector('main')?.textContent).toBeTruthy())
    const ways = [...document.querySelectorAll('a[href^="/"]')]
      .filter((link) => !link.closest('.switcher, [aria-label="Games"]'))
      .map((link) => link.getAttribute('href') ?? '')
    expect(ways.length).toBeGreaterThan(3)
    expect(ways.filter((href) => !/^\/words(\/|$)/.test(href))).toEqual([])
  })
})
