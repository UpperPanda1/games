import { encodePack } from '@games/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../src/app/routes.tsx'
import { currentGames, saveGame } from '../src/lib/games.ts'
import { createQueryClient } from '../src/lib/queries.ts'
import { updates } from '../src/lib/updates.ts'

const ANSWERS = [
  'zebra',
  'mango',
  'tulip',
  'otter',
  'piano',
  'quilt',
  'robin',
  'sugar',
  'viola',
  'uncle',
]
// Enough days to reach into a second year, made of words that fit no real date.
const PACK = Array.from({ length: 300 }, (_, i) => ANSWERS[i % ANSWERS.length] ?? '')

let respond: () => Response
beforeEach(() => {
  // Makes the site forget the games of the test before, as another tab would.
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
  respond = () => new Response(encodePack(PACK))
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => respond()),
  )
})

async function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const client = createQueryClient({ retryDelay: 0 })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router, client }
}

const type = (word: string) => {
  for (const key of word) fireEvent.keyDown(window, { key })
}
const enter = () => fireEvent.keyDown(window, { key: 'Enter' })
const guess = (word: string) => {
  type(word)
  enter()
}
/** Waits until the list of accepted words has arrived, so that Enter can judge a word. */
async function ready() {
  await screen.findByRole('group', { name: 'Keyboard' })
  await act(async () => {
    await import('../../../data/words/accepted.txt?raw')
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

describe('playing a puzzle', () => {
  it('goes from the first letter to the result, by keyboard', async () => {
    await open('/words/play/past/10')
    await ready()
    guess('crane')
    expect(screen.getByRole('img', { name: /^Guess 1: C not in word, R wrong place/ })).toBeTruthy()
    guess('zebra')
    expect(await screen.findByRole('heading', { name: 'Solved in 2' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Keyboard' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Next: #11' }).getAttribute('href')).toBe(
      '/words/play/past/11',
    )
  })

  it('says how many words each guess left, once the game is over', async () => {
    await open('/words/play/past/10')
    await ready()
    guess('slate')
    expect(screen.queryByText(/^Words left/)).toBeNull()
    guess('zebra')
    const line = await screen.findByText(/^Words left/)
    expect(line.textContent).toMatch(/^Words left after each guess: \d{2,3}, 1$/)
  })

  it('works by touch, and shows used letters on the keys after the reveal', async () => {
    await open('/words/play/past/20')
    await ready()
    for (const letter of 'crane') fireEvent.click(screen.getByRole('button', { name: letter }))
    fireEvent.click(screen.getByRole('button', { name: 'Enter' }))
    expect(screen.queryByRole('button', { name: /^c, / })).toBeNull()
    expect(await screen.findByRole('button', { name: 'c, not in word' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'a, wrong place' })).toBeTruthy()
  })

  it('takes over a second to turn a row, and lets you type meanwhile', async () => {
    await open('/words/play/past/21')
    await ready()
    vi.useFakeTimers()
    guess('crane')
    type('z')
    expect(screen.getByRole('img', { name: 'Typed: Z' })).toBeTruthy()
    act(() => vi.advanceTimersByTime(1100))
    expect(screen.queryByRole('button', { name: /^c, / })).toBeNull()
    act(() => vi.advanceTimersByTime(100))
    expect(screen.getByRole('button', { name: 'c, not in word' })).toBeTruthy()
  })

  it('tells the result of a guess at once when the next one follows quickly', async () => {
    await open('/words/play/past/22')
    await ready()
    vi.useFakeTimers()
    guess('crane')
    act(() => vi.advanceTimersByTime(900))
    guess('slate')
    // The row stops turning now, so its keys and its words must not wait any longer.
    expect(screen.getByText(/^Guess 1: C not in word/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'c, not in word' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^s, / })).toBeNull()
    act(() => vi.advanceTimersByTime(1200))
    expect(screen.getByText(/^Guess 2: S not in word/)).toBeTruthy()
  })

  it('refuses short and unknown words without using a guess', async () => {
    await open('/words/play/past/30')
    await ready()
    guess('cra')
    expect(screen.getByText('Not enough letters')).toBeTruthy()
    guess('qq')
    expect(screen.getByText('Not in the word list')).toBeTruthy()
    expect(screen.queryByRole('img', { name: /^Guess 1/ })).toBeNull()
    fireEvent.keyDown(window, { key: 'Backspace' })
    expect(screen.queryByText('Not in the word list')).toBeNull()
    expect(screen.getByRole('img', { name: 'Typed: C R A Q' })).toBeTruthy()
  })

  it.each(['ctrlKey', 'metaKey'])(
    'clears only the row being typed with %s and Backspace',
    async (held) => {
      await open('/words/play/past/30')
      await ready()
      guess('slate')
      for (const key of 'cran') fireEvent.keyDown(window, { key })
      expect(screen.getByRole('img', { name: 'Typed: C R A N' })).toBeTruthy()
      fireEvent.keyDown(window, { key: 'Backspace', [held]: true })
      expect(screen.queryByRole('img', { name: /^Typed: / })).toBeNull()
      expect(screen.getByRole('img', { name: /^Guess 1: S/ })).toBeTruthy()
      guess('crane')
      expect(screen.getByRole('img', { name: /^Guess 2: C/ })).toBeTruthy()
    },
  )

  it('shows the word after six wrong guesses', async () => {
    await open('/words/play/past/40')
    await ready()
    for (let i = 0; i < 6; i++) guess('crane')
    expect(await screen.findByRole('heading', { name: 'The word was ZEBRA' })).toBeTruthy()
  })

  it('leaves Enter to a focused button, and shortcuts to the browser', async () => {
    await open('/words/play/past/50')
    await ready()
    type('crane')
    fireEvent.keyDown(screen.getByRole('button', { name: 'Delete' }), { key: 'Enter' })
    fireEvent.keyDown(window, { key: 'r', ctrlKey: true })
    expect(screen.getByRole('img', { name: 'Typed: C R A N E' })).toBeTruthy()
  })

  it('brings back an unfinished game, with hard mode as it started', async () => {
    saveGame(60, { guesses: ['crane'], hard: true, finishedAt: null })
    await open('/words/play/past/60')
    await ready()
    expect(screen.getByRole('img', { name: /^Guess 1/ })).toBeTruthy()
    const hard = screen.getByRole('button', { name: 'Hard mode on' })
    expect(hard).toHaveProperty('disabled', true)
    guess('slate')
    expect(screen.getByText(/^Hard mode: /)).toBeTruthy()
  })

  it('keeps the mark of a game that was added to an account', async () => {
    saveGame(10, { guesses: ['crane'], hard: false, finishedAt: null, imported: true })
    await open('/words/play/past/10')
    await ready()
    guess('zebra')
    expect(currentGames().get(10)).toMatchObject({ imported: true, finishedAt: expect.any(Number) })
  })

  it('ends a game that a corrected word has solved, unless the server judged it', async () => {
    saveGame(10, { guesses: ['zebra'], hard: false, finishedAt: null })
    saveGame(11, { guesses: ['mango'], hard: false, finishedAt: null, sent: true })
    const { router } = await open('/words/play/past/10')
    await waitFor(() => expect(currentGames().get(10)?.finishedAt).not.toBeNull())
    // Two tabs would otherwise change and send it in turns without end.
    await act(() => router.navigate('/words/play/past/11'))
    await screen.findByRole('heading', { name: 'Solved in 1' })
    expect(currentGames().get(11)).toMatchObject({ finishedAt: null, sent: true })
  })

  it('does not take the focus when hard mode is switched with a click', async () => {
    await open('/words/play/past/61')
    await ready()
    const hard = screen.getByRole('button', { name: /^Hard mode/ })
    expect(fireEvent.pointerDown(hard)).toBe(false)
  })

  it('shakes for a refused word only, not for the good one after it', async () => {
    await open('/words/play/past/62')
    await ready()
    guess('qqqqq')
    expect(document.querySelectorAll('.shake')).toHaveLength(1)
    for (let i = 0; i < 5; i++) fireEvent.keyDown(window, { key: 'Backspace' })
    guess('crane')
    expect(document.querySelectorAll('.shake')).toHaveLength(0)
  })

  it('goes on when a refresh of the puzzles fails, unless they were switched off', async () => {
    const { client } = await open('/words/play/past/63')
    await ready()
    const refresh = () =>
      act(async () => {
        await client.refetchQueries({ queryKey: ['pack', 'past'] })
        // The library tells the screen in a later task.
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
    respond = () => Response.json({}, { status: 500 })
    await refresh()
    expect(client.getQueryState(['pack', 'past'])?.status).toBe('error')
    expect(screen.getByRole('group', { name: 'Keyboard' })).toBeTruthy()

    const off = { error: { code: 'pack_off', message: 'These puzzles are not available' } }
    respond = () => Response.json(off, { status: 404 })
    await refresh()
    expect(await screen.findByText('These puzzles are not available.')).toBeTruthy()
  })

  it('gets a new day that the copy on this device does not have yet', async () => {
    const copy = encodePack(PACK.slice(0, -1))
    localStorage.setItem('pack:past', `${Date.now()} ${copy}`)
    await open(`/words/play/past/${PACK.length - 1}`)
    await ready()
    expect(screen.getByRole('heading', { name: `#${PACK.length - 1}` })).toBeTruthy()
  })

  it('says so when there is no such day, after asking once', async () => {
    localStorage.setItem('pack:past', `${Date.now()} ${encodePack(PACK)}`)
    await open(`/words/play/past/${PACK.length}`)
    expect(await screen.findByRole('heading', { name: 'There is no puzzle here' })).toBeTruthy()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('opens the next puzzle with an empty board', async () => {
    const { router } = await open('/words/play/past/70')
    await ready()
    guess('zebra')
    fireEvent.click(await screen.findByRole('link', { name: 'Next: #71' }))
    expect(router.state.location.pathname).toBe('/words/play/past/71')
    expect(await screen.findAllByRole('img', { name: 'Empty row' })).toHaveLength(6)
  })

  it('walks through the days, played or not, and keeps the filter of the calendar', async () => {
    saveGame(101, { guesses: ['mango'], hard: false, finishedAt: 1 })
    const { router } = await open('/words/play/past/100')
    await act(() => router.navigate('/words/play/past/100', { state: { show: 'open' } }))
    fireEvent.click(await screen.findByRole('link', { name: 'Next puzzle, #101' }))
    expect(await screen.findByRole('heading', { name: '#101' })).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Previous puzzle, #100' }))
    expect(await screen.findByRole('heading', { name: '#100' })).toBeTruthy()
    const archive = within(screen.getByRole('main')).getByRole('link', { name: 'Archive' })
    expect(archive.getAttribute('href')).toBe('/words/archive?m=2021-09&show=open')
  })

  it.each([
    [0, 'Previous', 'Next puzzle, #1'],
    [299, 'Next', 'Previous puzzle, #298'],
  ])('has one way to go from #%i', async (no, closed, way) => {
    await open(`/words/play/past/${no}`)
    expect(await screen.findByRole('link', { name: way })).toBeTruthy()
    expect(screen.getByRole('button', { name: closed })).toHaveProperty('disabled', true)
  })

  it('jumps to an unfinished puzzle, never to the one on screen', async () => {
    for (let no = 0; no < 300; no++) {
      if (no !== 120 && no !== 200) {
        saveGame(no, { guesses: [PACK[no] ?? ''], hard: false, finishedAt: 1 })
      }
    }
    saveGame(200, { guesses: ['crane'], hard: false, finishedAt: null })
    // Points at #120 itself, the first unfinished one from there.
    vi.spyOn(Math, 'random').mockReturnValue(119.5 / 300)
    const { router } = await open('/words/play/past/120')
    fireEvent.click(await screen.findByRole('button', { name: 'Random' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/words/play/past/200'))

    // Nothing is left to finish, but the button still leads somewhere else.
    saveGame(120, { guesses: ['zebra'], hard: false, finishedAt: 1 })
    saveGame(200, { guesses: ['zebra'], hard: false, finishedAt: 1 })
    vi.spyOn(Math, 'random').mockReturnValue(200.5 / 300)
    fireEvent.click(await screen.findByRole('button', { name: 'Random' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/words/play/past/201'))
  })

  it('does not give the focus to a button beside the game when it is clicked', async () => {
    await open('/words/play/past/61')
    await ready()
    for (const button of [
      screen.getByRole('link', { name: /^Previous/ }),
      screen.getByRole('button', { name: 'Random' }),
      screen.getByRole('link', { name: /^Next/ }),
    ]) {
      expect(fireEvent.pointerDown(button)).toBe(false)
    }
  })

  it('copies a result without letters', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, language: 'en', clipboard: { writeText } })
    saveGame(80, { guesses: ['crane', 'zebra'], hard: false, finishedAt: 1 })
    await open('/words/play/past/80')
    fireEvent.click(await screen.findByRole('button', { name: 'Copy result' }))
    expect(await screen.findByText('Copied')).toBeTruthy()
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('#80 2/6\n'))
  })

  it.each(['300', '-1', 'abc', '1e2', '99999'])('has no puzzle at %s', async (no) => {
    await open(`/words/play/past/${no}`)
    expect(await screen.findByRole('heading', { name: 'There is no puzzle here' })).toBeTruthy()
  })
})

describe('the archive', () => {
  it('opens on the newest month and offers the next puzzle', async () => {
    await open('/words/archive')
    expect(await screen.findByRole('link', { name: '2022', current: true })).toBeTruthy()
    // Number 299 is April 14, 2022.
    const april = screen.getByRole('region', { name: 'April 2022' })
    expect(within(april).getAllByRole('link')).toHaveLength(14)
  })

  it('shows how each day went, in words as well as color', async () => {
    saveGame(250, { guesses: ['zebra'], hard: false, finishedAt: 1 })
    saveGame(251, { guesses: Array(6).fill('crane'), hard: false, finishedAt: 2 })
    saveGame(252, { guesses: ['crane', 'slate'], hard: false, finishedAt: null })
    await open('/words/archive')
    await screen.findByRole('link', { name: /24 February 2022, number 250, solved in 1 guess$/ })
    screen.getByRole('link', { name: /number 251, not solved$/ })
    screen.getByRole('link', { name: /number 252, in progress, 2 guesses$/ })
    screen.getByRole('link', { name: 'Continue #252' })
  })

  it('moves by day and month with the keys, across years', async () => {
    const { router } = await open('/words/archive?m=2022-01')
    const day = async (no: number) =>
      (await screen.findByRole('link', { name: new RegExp(`number ${no},`) })) as HTMLElement
    const first = await day(196) // January 1, 2022
    first.focus()
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(await day(203))
    fireEvent.keyDown(await day(203), { key: 'PageUp' })
    expect(router.state.location.search).toBe('?m=2021-12')
    expect(document.activeElement).toBe(await day(172)) // December 8, 2021
    fireEvent.keyDown(await day(172), { key: 'Home' })
    expect(fireEvent.keyDown(await day(172), { key: 'ArrowLeft', altKey: true })).toBe(true)
    expect(document.activeElement).toBe(await day(172))
  })

  it('opens a puzzle by date, and asks when a date can mean two days', async () => {
    const { router } = await open('/words/archive')
    const box = await screen.findByRole('textbox', { name: 'Puzzle number or date' })
    const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    fireEvent.keyDown(window, { key: '/' })
    expect(document.activeElement).toBe(box)

    fireEvent.change(box, { target: { value: '02/03/2022' } })
    submit()
    expect(screen.getByRole('link', { name: '2 March 2022' })).toBeTruthy()
    fireEvent.change(box, { target: { value: 'nothing' } })
    submit()
    expect(screen.getByText(/^No puzzle matches that/)).toBeTruthy()
    fireEvent.change(box, { target: { value: '#12' } })
    submit()
    await waitFor(() => expect(router.state.location.pathname).toBe('/words/play/past/12'))
  })

  it.each(['?m=1999-01', '?m=2022-13', '?m=x', '?m=2031-01'])('ignores %s', async (search) => {
    await open(`/words/archive${search}`)
    expect(await screen.findByRole('link', { name: '2022', current: true })).toBeTruthy()
  })

  it('says what went wrong and can try again', async () => {
    respond = () =>
      Response.json({ error: { code: 'x', message: 'Down for a moment' } }, { status: 500 })
    await open('/words/archive')
    expect(await screen.findByText('Down for a moment.')).toBeTruthy()
    respond = () => new Response(encodePack(PACK))
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Archive' })).toBeTruthy()
  })
})

describe('a new version of the site', () => {
  it('waits for the end of a puzzle', async () => {
    vi.spyOn(updates, 'ready').mockReturnValue(true)
    const apply = vi.spyOn(updates, 'apply').mockResolvedValue()
    await open('/words/play/past/10')
    await ready()
    expect(screen.queryByRole('button', { name: /new version/ })).toBeNull()
    guess('zebra')
    fireEvent.click(await screen.findByRole('button', { name: 'Load the new version' }))
    expect(apply).toHaveBeenCalled()
    vi.restoreAllMocks()
  })
})

describe('the first page of the word game', () => {
  it('is the latest puzzle, with an address of its own', async () => {
    const { router } = await open('/words')
    await ready()
    expect(router.state.location.pathname).toBe(`/words/play/past/${PACK.length - 1}`)
  })

  it('opens the copy on the device when the server takes too long', async () => {
    localStorage.setItem('pack:past', `1 ${encodePack(PACK.slice(0, -1))}`)
    vi.stubGlobal('fetch', () => new Promise(() => {}))
    const { router } = await open('/words')
    await screen.findByRole('group', { name: 'Keyboard' }, { timeout: 3000 })
    expect(router.state.location.pathname).toBe(`/words/play/past/${PACK.length - 2}`)
  })

  it('opens a day that came early, when the copy has all that have ended', async () => {
    // #298 is over everywhere, and #299 is still going on.
    vi.setSystemTime(Date.parse('2022-04-14T13:00:00Z'))
    try {
      localStorage.setItem('pack:past', `1 ${encodePack(PACK.slice(0, -1))}`)
      const { router } = await open('/words')
      await ready()
      expect(router.state.location.pathname).toBe(`/words/play/past/${PACK.length - 1}`)
    } finally {
      vi.useRealTimers()
    }
  })

  // The second copy is a minute old, which is new enough for every other page.
  it.each([1, Date.now() - 60_000])('asks for today before it opens an older copy', async (at) => {
    localStorage.setItem('pack:past', `${at} ${encodePack(PACK.slice(0, -1))}`)
    const { router } = await open('/words')
    await ready()
    expect(router.state.location.pathname).toBe(`/words/play/past/${PACK.length - 1}`)
  })
})
