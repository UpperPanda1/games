import { type AdminOverview, encodePack } from '@games/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createBrowserRouter, createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../src/app/routes.tsx'
import { saveGame } from '../src/lib/games.ts'
import { createQueryClient } from '../src/lib/queries.ts'

const PACK = Array.from({ length: 300 }, () => 'zebra')
type Answer = (path: string, init: RequestInit) => Response | undefined
let answer: Answer

beforeEach(() => {
  sessionStorage.clear()
  // Makes the site forget the games of the test before, as another tab would.
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
  answer = () => undefined
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (path: string, init: RequestInit = {}) =>
        answer(path, init) ?? new Response(encodePack(PACK)),
    ),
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

describe('the calendar filter', () => {
  // Number 250 is 24 February 2022.
  beforeEach(() => saveGame(250, { guesses: ['zebra'], hard: false, finishedAt: 1 }))

  it('steps the other days back, stays in the address and switches off again', async () => {
    const router = open('/words/archive?m=2022-02')
    const solved = await screen.findByRole('link', { name: /number 250, solved/ })
    const other = screen.getByRole('link', { name: /number 251, not played/ })
    const before = other.className

    fireEvent.click(screen.getByRole('button', { name: 'Solved' }))
    expect(other.className).not.toBe(before)
    expect(solved.className).toMatch(/won/)
    expect(router.state.location.search).toBe('?m=2022-02&show=won')
    expect(screen.getByRole('button', { name: 'Solved', pressed: true })).toBeTruthy()

    fireEvent.click(screen.getByRole('link', { name: '2021' }))
    await waitFor(() => expect(router.state.location.search).toBe('?m=2021-06&show=won'))
    fireEvent.click(screen.getByRole('button', { name: 'Solved' }))
    await waitFor(() => expect(router.state.location.search).toBe('?m=2021-06'))
  })

  it('is still there after opening a day and going back', async () => {
    const router = open('/words/archive?m=2022-02&show=open')
    fireEvent.click(await screen.findByRole('link', { name: /number 251, not played/ }))
    await screen.findByRole('group', { name: 'Keyboard' })
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: 'Archive' }))
    await waitFor(() => expect(router.state.location.search).toBe('?m=2022-02&show=open'))
  })

  it('ignores a filter that does not exist', async () => {
    open('/words/archive?m=2022-02&show=nonsense')
    const day = await screen.findByRole('link', { name: /number 251, not played/ })
    expect(day.className).not.toMatch(/aside/)
  })
})

describe('the statistics page', () => {
  it('invites a new player to start', async () => {
    open('/words/stats')
    expect(await screen.findByText(/^Nothing here yet/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Pick a puzzle' })).toBeTruthy()
  })

  it('counts finished games only', async () => {
    const now = Date.now()
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: now - 2 })
    saveGame(2, { guesses: ['crane', 'slate', 'zebra'], hard: false, finishedAt: now - 1 })
    saveGame(3, { guesses: Array(6).fill('crane'), hard: false, finishedAt: now })
    saveGame(4, { guesses: ['crane'], hard: false, finishedAt: null })
    open('/words/stats')
    const figure = async (name: string) =>
      (await screen.findByText(name)).parentElement?.querySelector('dd')?.textContent
    expect(await figure('Games finished')).toBe('3')
    expect(await figure('Solved')).toBe('67%')
    // 1, 3 and 7 for the miss.
    expect(await figure('Average guesses')).toMatch(/^3\.67/)
    expect(await figure('Solved in a row')).toBe('0Best 2')
    expect(await figure('Days in a row')).toBe('1Best 1')
    expect(screen.getByText('Solved in 3: 1')).toBeTruthy()
    expect(screen.getByText('Not solved: 1')).toBeTruthy()
    const latest = screen.getByRole('region', { name: 'Latest games' })
    const links = within(latest).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual(['#3', '#2', '#1'])
    // Three games say nothing yet about a word, a kind of answer or a trend.
    expect(screen.queryByRole('region', { name: 'First words' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Repeated letters' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Average over time' })).toBeNull()
  })

  it('compares first words and repeated letters once there are enough games', async () => {
    const answers = ['zebra', 'otter', 'mango', 'tulip', 'sugar', 'geese', 'piano']
    const pack = Array.from({ length: 70 }, (_, i) => answers[i % answers.length] ?? '')
    answer = () => new Response(encodePack(pack))
    for (let no = 0; no < 29; no++) {
      const word = answers[no % answers.length] ?? ''
      const row = no === 1 ? Array(6).fill('crane') : [no % 2 ? 'crane' : 'adieu', 'slate', word]
      saveGame(no, { guesses: row, hard: false, finishedAt: no + 1 })
    }
    saveGame(40, { guesses: ['crane'], hard: false, finishedAt: null })
    open('/words/stats')
    const rows = (region: HTMLElement) =>
      within(region)
        .getAllByRole('row')
        .map((row) => Array.from(row.children, (cell) => cell.textContent))
    expect(rows(await screen.findByRole('region', { name: 'First words' }))).toEqual([
      ['Word', 'Games', 'Average'],
      ['ADIEU', '15', '3.00'],
      ['CRANE', '14', '3.29'],
    ])
    expect(rows(screen.getByRole('region', { name: 'Repeated letters' }))).toEqual([
      ['Answer', 'Games', 'Solved', 'Average'],
      ['A letter twice or more', '8', '88%', '3.50'],
      ['Five different letters', '21', '100%', '3.00'],
    ])
    expect(screen.queryByRole('region', { name: 'Average over time' })).toBeNull()

    // The first average of 30 alone draws no line.
    act(() => void saveGame(30, { guesses: ['otter', 'mango'], hard: false, finishedAt: 31 }))
    expect(screen.queryByRole('region', { name: 'Average over time' })).toBeNull()
    act(() => {
      saveGame(31, { guesses: ['otter', 'zebra', 'zebra', 'tulip'], hard: false, finishedAt: 32 })
    })
    const trend = await screen.findByRole('region', { name: 'Average over time' })
    expect(trend.textContent).toContain(
      'Your last 30 games average 3.13, your best 30 in a row 3.10.',
    )
  })
})

describe('a word that was corrected after the game', () => {
  it('counts a finished game as going on, everywhere', async () => {
    saveGame(7, { guesses: ['crane'], hard: false, finishedAt: 5 })
    open('/words/archive?m=2021-06')
    await screen.findByRole('link', { name: /number 7, in progress/ })
    expect(screen.getByText(/300 to play/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Continue #7' })).toBeTruthy()
  })

  it('counts an open game as finished, everywhere, and notes when', async () => {
    saveGame(7, { guesses: ['crane', 'zebra'], hard: false, finishedAt: null })
    const router = open('/words/archive?m=2021-06')
    await screen.findByRole('link', { name: /number 7, solved in 2/ })
    expect(screen.getByText(/1 of 300 finished/)).toBeTruthy()
    expect(screen.queryByRole('link', { name: /^Continue/ })).toBeNull()
    await router.navigate('/words/play/past/7')
    await screen.findByRole('heading', { name: 'Solved in 2' })
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem('game:past:7') ?? '').at).toBeGreaterThan(0),
    )
    await router.navigate('/words/stats')
    expect(await screen.findByText('Games finished')).toBeTruthy()
  })
})

describe('settings', () => {
  it('keeps what another tab chose', async () => {
    open('/words/settings')
    await screen.findByRole('radio', { name: 'High' })
    localStorage.setItem('settings', '{"contrast":"high","keyboard":"large"}')
    window.dispatchEvent(new StorageEvent('storage', { key: 'settings' }))
    expect(document.documentElement.dataset.contrast).toBe('high')
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'High' })).toHaveProperty('checked', true),
    )
    fireEvent.click(screen.getByRole('radio', { name: 'Outline' }))
    expect(JSON.parse(localStorage.getItem('settings') ?? '')).toMatchObject({
      contrast: 'high',
      keyboard: 'large',
      near: 'outline',
    })
  })

  it('puts every choice about looks on the page', async () => {
    open('/words/settings')
    fireEvent.click(await screen.findByRole('radio', { name: 'Outline' }))
    fireEvent.click(screen.getByRole('radio', { name: 'High' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Large' }))
    expect(document.documentElement.dataset).toMatchObject({
      near: 'outline',
      contrast: 'high',
      keyboard: 'large',
    })
    expect(JSON.parse(localStorage.getItem('settings') ?? '')).toMatchObject({ near: 'outline' })
  })

  it('is green and yellow until another color scheme is chosen, in words too', async () => {
    const router = open('/words/settings')
    expect(await screen.findByRole('radio', { name: 'Green and yellow' })).toHaveProperty(
      'checked',
      true,
    )
    await router.navigate('/words/about')
    expect(await screen.findByText(/a green tile means .* a yellow one/)).toBeTruthy()

    await router.navigate('/words/settings')
    fireEvent.click(await screen.findByRole('radio', { name: 'Blue and orange' }))
    expect(document.documentElement.dataset.palette).toBe('blue')
    await router.navigate('/words/about')
    expect(await screen.findByText(/a blue tile means .* an orange one/)).toBeTruthy()
  })

  it('shows solid tiles, also where the old outline was saved without being chosen', async () => {
    // What a browser holds after changing only the colors, before solid became the default.
    localStorage.setItem('settings', '{"theme":"light","tiles":"outline","hard":"on"}')
    window.dispatchEvent(new StorageEvent('storage', { key: 'settings' }))
    open('/words/settings')
    expect(await screen.findByRole('radio', { name: 'Solid' })).toHaveProperty('checked', true)
    expect(document.documentElement.dataset).toMatchObject({ near: 'solid', theme: 'light' })
    expect(screen.getByRole('radio', { name: 'On' })).toHaveProperty('checked', true)
  })
})

describe('the way back from the settings', () => {
  /** The browser's own history, because the way back depends on it. */
  async function openInBrowser(path: string) {
    window.history.replaceState(null, '', path)
    const router = createBrowserRouter(routes)
    render(
      <QueryClientProvider client={createQueryClient({ retryDelay: 0 })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    return router
  }
  const goBack = async () => fireEvent.click(await screen.findByRole('button', { name: 'Back' }))

  it('leads to the screen before, with its address', async () => {
    const router = await openInBrowser('/words/archive?m=2022-02&show=open')
    fireEvent.click(await screen.findByRole('link', { name: 'Settings' }))
    await goBack()
    await waitFor(() => expect(router.state.location.pathname).toBe('/words/archive'))
    expect(router.state.location.search).toBe('?m=2022-02&show=open')
    router.dispose()
  })

  it('is not lost by skipping to the content', async () => {
    const router = await openInBrowser('/words/play/past/100')
    fireEvent.click(await screen.findByRole('link', { name: 'Settings' }))
    const skip = await screen.findByRole('link', { name: 'Skip to content' })
    // The browser itself would jump to #content, a new entry that the router knows nothing about.
    expect(fireEvent.click(skip)).toBe(false)
    expect(document.activeElement?.id).toBe('content')
    await goBack()
    await waitFor(() => expect(router.state.location.pathname).toBe('/words/play/past/100'))
    router.dispose()
  })

  it('leads to the first page when it was opened directly', async () => {
    const router = await openInBrowser('/words/settings')
    // A second click on the same link replaces the entry and leaves nothing to go back to.
    fireEvent.click(await screen.findByRole('link', { name: 'Settings' }))
    await goBack()
    await waitFor(() => expect(router.state.location.pathname).toBe('/words/play/past/299'))
    router.dispose()
  })
})

describe('a day with two answers', () => {
  it('says so after the game, not before', async () => {
    open('/words/play/past/241')
    await screen.findByRole('group', { name: 'Keyboard' })
    expect(screen.queryByText(/AGORA/)).toBeNull()
  })

  it('names the other word once the game is over', async () => {
    saveGame(241, { guesses: ['zebra'], hard: false, finishedAt: 1 })
    open('/words/play/past/241')
    expect(await screen.findByText(/AGORA/)).toBeTruthy()
  })
})

describe('reporting a problem', () => {
  it('sends the words together with the puzzle they are about', async () => {
    const sent: unknown[] = []
    answer = (path, init) => {
      if (path !== '/api/reports') return undefined
      sent.push(JSON.parse(String(init.body)))
      return Response.json({ ok: true }, { status: 201 })
    }
    open('/words/about?from=/play/past/62#report')
    const box = await screen.findByRole('textbox', { name: /What is wrong with #62/ })
    expect(document.activeElement).toBe(box)
    fireEvent.change(box, { target: { value: 'Wrong word' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('Sent. Thank you')).toBeTruthy()
    expect(sent).toEqual([{ page: '/words/play/past/62', text: 'Wrong word' }])
    expect(box).toHaveProperty('value', '')
  })

  it('keeps the words when sending fails', async () => {
    answer = (path) =>
      path === '/api/reports' ? refusal(429, 'slow_down', 'Wait a minute') : undefined
    open('/words/about?from=/somewhere')
    const box = await screen.findByRole('textbox', { name: /^Report a problem/ })
    fireEvent.change(box, { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Wait a minute')
    expect(box).toHaveProperty('value', 'Hello')
  })
})

describe('the owner page', () => {
  const OVERVIEW: AdminOverview = {
    enabled: true,
    count: 300,
    next: { no: 300, day: '2022-04-15' },
    due: 2,
    reports: [{ id: 9, sentAt: 1, page: '/words/play/past/62', text: 'Wrong <b>word</b>' }],
  }
  let calls: { path: string; method: string; body: unknown }[]

  beforeEach(() => {
    calls = []
    answer = (path, init) => {
      if (!path.startsWith('/api/admin')) return undefined
      if (new Headers(init.headers).get('authorization') !== 'Bearer the-key') {
        return refusal(401, 'wrong_key', 'That is not the key')
      }
      const body = init.body ? JSON.parse(String(init.body)) : null
      calls.push({ path, method: init.method ?? 'GET', body })
      return Response.json(OVERVIEW)
    }
  })

  async function enter(key = 'the-key') {
    const router = open('/admin')
    fireEvent.change(await screen.findByLabelText('Key'), { target: { value: key } })
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    return router
  }

  it('asks for the key again when it is wrong', async () => {
    await enter('nonsense')
    expect((await screen.findByRole('alert')).textContent).toBe('That is not the key')
    expect(sessionStorage.length).toBe(0)
  })

  it('shows what waits, and a report as plain text', async () => {
    await enter()
    expect(await screen.findByText(/2 days are due/)).toBeTruthy()
    expect(screen.getByText('Wrong <b>word</b>')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(calls.at(-1)).toEqual({ path: '/api/admin/reports/9', method: 'DELETE', body: null }),
    )
  })

  it('removes all reports it has shown', async () => {
    await enter()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove all' }))
    await waitFor(() => expect(calls.at(-1)?.path).toBe('/api/admin/reports?upTo=9'))
  })

  it('adds the next day, and asks again before anything unusual', async () => {
    const normal = answer
    answer = (path, init) => {
      const body = init.body ? JSON.parse(String(init.body)) : null
      if (path === '/api/admin/puzzles' && !body.confirm) {
        return refusal(409, 'confirm', 'Use it anyway?')
      }
      return normal(path, init)
    }
    await enter()
    const word = await screen.findByLabelText('Word')
    fireEvent.change(word, { target: { value: 'Mango' } })
    fireEvent.change(screen.getByLabelText('The word again'), { target: { value: 'mango' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save #300' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, use it' }))
    expect(await screen.findByText('Saved #300')).toBeTruthy()
    expect(calls.at(-1)?.body).toEqual({ no: 300, answer: 'mango', again: 'mango', confirm: true })
    expect(word).toHaveProperty('value', '')
  })

  it('shows the owner a new day at once, whatever copy this browser has', async () => {
    localStorage.setItem('pack:past', `${Date.now()} ${encodePack(PACK)}`)
    const normal = answer
    answer = (path, init) =>
      path.startsWith('/api/packs')
        ? new Response(encodePack([...PACK, 'mango']))
        : normal(path, init)
    const router = await enter()
    for (const label of ['Word', 'The word again']) {
      fireEvent.change(await screen.findByLabelText(label), { target: { value: 'mango' } })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save #300' }))
    await screen.findByText('Saved #300')
    await router.navigate('/words')
    await waitFor(() => expect(router.state.location.pathname).toBe('/words/play/past/300'))
  })

  it('takes a second press to switch the puzzles off', async () => {
    await enter()
    fireEvent.click(await screen.findByRole('button', { name: 'Switch the puzzles off' }))
    expect(calls.some(({ path }) => path === '/api/admin/pack')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Yes, switch them off' }))
    await waitFor(() => expect(calls.at(-1)?.body).toEqual({ enabled: false }))
  })
})
