import {
  type Board2048,
  type Circle,
  encodeKept2048,
  encodePack,
  replay2048,
  settle2048,
} from '@games/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../src/app/routes.tsx'
import { setAccount } from '../src/lib/account.ts'
import { saveGame } from '../src/lib/games.ts'
import { ended2048, open2048, save2048, store2048 } from '../src/lib/games-2048.ts'
import { createQueryClient } from '../src/lib/queries.ts'
import { changeSettings } from '../src/lib/settings.ts'
import { idOf, movesOf, savedOf } from './play-2048.ts'

const KEYS = { u: 'ArrowUp', r: 'ArrowRight', d: 'ArrowDown', l: 'ArrowLeft' } as const
type Letter = keyof typeof KEYS

let answers: Record<string, unknown>
afterEach(() => vi.unstubAllGlobals())
beforeEach(() => {
  setAccount(null)
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
  changeSettings({ motion: 'on', pad: 'off' })
  answers = {}
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      path in answers
        ? Response.json(answers[path])
        : path.startsWith('/api/sync')
          ? Response.json({ rev: 0, games: '' })
          : new Response(encodePack(Array.from({ length: 30 }, () => 'zebra'))),
    ),
  )
})

function open(path = '/2048') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <QueryClientProvider client={createQueryClient({ retryDelay: 0 })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

const key = (name: string, more = {}) => fireEvent.keyDown(document.body, { key: name, ...more })
async function board() {
  const element = await screen.findByRole('group', { name: 'Board' })
  // The keys are listened to a moment after the board is there.
  await act(async () => {})
  return element
}
/** The board as it is read out. */
const rows = async () =>
  within(await board())
    .getAllByRole('img')
    .map((row) => row.getAttribute('aria-label'))
const shown = (cells: readonly number[]) =>
  [0, 1, 2, 3].map(
    (row) =>
      `Row ${row + 1}: ${cells
        .slice(row * 4, row * 4 + 4)
        .map((level) => (level === 0 ? 'empty' : 2 ** level))
        .join(', ')}`,
  )
/** The game on the screen, from storage. */
const playing = () => [...open2048()][0] ?? ['', undefined]

describe('a game of 2048', () => {
  it('begins with two tiles and is saved with the first move', async () => {
    open()
    expect((await rows()).join().match(/\d+(?=,|$)/g)?.length).toBeGreaterThanOrEqual(2)
    expect(open2048().size).toBe(0)
    for (const name of Object.values(KEYS)) key(name)
    const [id, saved] = playing()
    expect(saved?.n).toBeGreaterThan(0)
    expect(await rows()).toEqual(shown(replay2048(id, saved?.moves ?? '').cells))
  })

  it('goes on where it was left, by letter keys too, and shows score and best', async () => {
    const moves = movesOf(2, 60)
    save2048(idOf(1), savedOf(1, movesOf(1), { score: 7777 }))
    save2048(idOf(2), savedOf(2, moves.slice(0, 50)))
    open()
    expect(await rows()).toEqual(shown(replay2048(idOf(2), moves.slice(0, 50)).cells))
    const letters = { u: 'w', r: 'd', d: 's', l: 'A' }
    for (const move of moves.slice(50)) key(letters[move as Letter])
    const { cells, score } = replay2048(idOf(2), moves)
    expect(await rows()).toEqual(shown(cells))
    expect(screen.getByText('Score').nextSibling?.textContent).toBe(score.toLocaleString('en'))
    expect(screen.getByText('Best').nextSibling?.textContent).toBe('7,777')
  })

  it('says what a move did', async () => {
    const moves = movesOf(2, 50)
    save2048(idOf(2), savedOf(2, moves.slice(0, 49)))
    open()
    await board()
    key(KEYS[moves[49] as Letter])
    expect(
      screen.getByText(/^(Up|Down|Left|Right)\. .*New [24] in row \d, column \d\. Score \d+$/),
    ).toBeTruthy()
  })

  it('leaves keys alone that belong to the browser, a field or a sheet', async () => {
    save2048(idOf(2), savedOf(2, movesOf(2, 150)))
    open()
    const before = await rows()
    for (const more of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      for (const name of ['s', 'a', 'd', 'ArrowLeft']) key(name, more)
    }
    fireEvent.click(screen.getByRole('button', { name: 'New game' }))
    const sheet = await screen.findByRole('dialog', { name: 'Start a new game?' })
    for (const name of Object.values(KEYS)) fireEvent.keyDown(sheet, { key: name })
    expect(await rows()).toEqual(before)
  })

  it('moves once for each swipe, as soon as the finger has gone far enough', async () => {
    const moves = movesOf(2, 21)
    save2048(idOf(2), savedOf(2, moves.slice(0, 20)))
    open()
    const area = await board()
    const by = { u: [0, -1], r: [1, 0], d: [0, 1], l: [-1, 0] }[moves[20] as Letter] ?? [0, 0]
    const at = (far: number) => ({
      clientX: 100 + (by[0] ?? 0) * far,
      clientY: 100 + (by[1] ?? 0) * far,
      isPrimary: true,
      button: 0,
      buttons: 1,
    })
    // Let go outside the window.
    fireEvent.pointerDown(area, at(0))
    fireEvent.pointerMove(area, { ...at(40), buttons: 0 })
    expect(playing()[1]?.n).toBe(20)
    fireEvent.pointerDown(area, at(0))
    fireEvent.pointerMove(area, at(20))
    expect(playing()[1]?.n).toBe(20)
    fireEvent.pointerMove(area, at(30))
    fireEvent.pointerMove(area, at(90))
    expect(playing()[1]?.n).toBe(21)
    // A second finger enlarges the page.
    fireEvent.pointerUp(area)
    fireEvent.pointerDown(area, { ...at(0), isPrimary: false })
    for (const to of [
      [200, 100],
      [100, 200],
      [0, 100],
      [100, 0],
    ]) {
      fireEvent.pointerMove(area, { clientX: to[0], clientY: to[1], isPrimary: false })
    }
    expect(playing()[1]?.n).toBe(21)
  })

  it('takes a flick that is over before the browser has told of any way', async () => {
    const moves = movesOf(2, 21)
    save2048(idOf(2), savedOf(2, moves.slice(0, 20)))
    open()
    const area = await board()
    const [x, y] = { u: [0, -40], r: [40, 0], d: [0, 40], l: [-40, 0] }[moves[20] as Letter] ?? []
    const at = (far: 0 | 1) => ({
      clientX: 100 + (x ?? 0) * far,
      clientY: 100 + (y ?? 0) * far,
      isPrimary: true,
      button: 0,
    })
    // A tap is none, and neither is a touch that the browser took for itself.
    fireEvent.pointerDown(area, { ...at(0), buttons: 1 })
    fireEvent.pointerUp(area, at(0))
    fireEvent.pointerDown(area, { ...at(0), buttons: 1 })
    fireEvent.pointerCancel(area, at(1))
    fireEvent.pointerUp(area, at(1))
    expect(playing()[1]?.n).toBe(20)
    fireEvent.pointerDown(area, { ...at(0), buttons: 1 })
    fireEvent.pointerUp(area, at(1))
    expect(playing()[1]?.n).toBe(21)
  })

  it('has a button for each direction, whatever the settings say', async () => {
    open()
    await board()
    const pad = screen.getByRole('group', { name: 'Move' })
    for (const button of within(pad).getAllByRole('button')) fireEvent.click(button)
    expect(playing()[1]?.n).toBeGreaterThan(0)
  })

  it('ends when nothing can move, and is counted', async () => {
    const moves = movesOf(1)
    save2048(idOf(1), savedOf(1, moves.slice(0, -1), { state: 'open' }))
    open()
    await board()
    key(KEYS[moves.at(-1) as Letter])
    expect(await screen.findByText('No moves left')).toBeTruthy()
    expect(ended2048().get(idOf(1))).toMatchObject({ state: 'over', n: moves.length })
    expect(screen.getByRole('button', { name: 'Copy result' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'New game' }))
    await waitFor(() => expect(screen.queryByText('No moves left')).toBeNull())
    expect(screen.getByText('Score').nextSibling?.textContent).toBe('0')
  })

  it('asks before it puts away a game that counts', async () => {
    save2048(idOf(2), savedOf(2, movesOf(2, 150)))
    open()
    await board()
    fireEvent.click(screen.getByRole('button', { name: 'New game' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Start a new game' }))
    await waitFor(() => expect(ended2048().get(idOf(2))?.state).toBe('left'))
    expect(open2048().size).toBe(0)
  })

  it('forgets a false start, but tells the server if it knows of it', async () => {
    save2048(idOf(2), savedOf(2, movesOf(2, 10)))
    open()
    await board()
    fireEvent.click(screen.getByRole('button', { name: 'New game' }))
    expect([open2048().size, ended2048().size]).toEqual([0, 0])
    for (const name of Object.values(KEYS)) key(name)
    const [id, saved] = playing()
    if (saved) act(() => void save2048(id, { ...saved, known: true }))
    fireEvent.click(screen.getByRole('button', { name: 'New game' }))
    expect(ended2048().get(id)?.state).toBe('left')
  })

  it('takes over what another tab did, in place of its own move', async () => {
    save2048(idOf(2), savedOf(2, movesOf(2, 20)))
    open()
    await board()
    const longer = savedOf(2, movesOf(2, 30))
    const text = JSON.parse(localStorage.getItem(`2048:${idOf(2)}`) ?? '')
    localStorage.setItem(`2048:${idOf(2)}`, JSON.stringify({ ...text, m: longer.moves, n: 30 }))
    key('ArrowLeft')
    expect(await rows()).toEqual(shown(replay2048(idOf(2), longer.moves ?? '').cells))
    expect(screen.getByText('Continued on another device or tab')).toBeTruthy()
  })

  it('keeps the new board when the server answers for the old one', async () => {
    setAccount({ id: 'ana', name: 'Ana', username: 'ana' })
    save2048(idOf(3), savedOf(3, movesOf(3, 40), { at: 5 }))
    save2048(idOf(2), savedOf(2, movesOf(2, 150), { at: 9 }))
    open()
    await board()
    fireEvent.click(screen.getByRole('button', { name: 'New game' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Start a new game' }))
    const before = await rows()
    act(() => {
      store2048('ana', new Map(), { games: '', rev: 1, rewound: true })
    })
    expect(await rows()).toEqual(before)
    expect(screen.getByRole('button', { name: /^Go on with your other game/ })).toBeTruthy()
  })

  it('takes up a game that arrives from the account after the page has opened', async () => {
    setAccount({ id: 'ana', name: 'Ana', username: 'ana' })
    open()
    await board()
    const moves = movesOf(2, 40)
    const game = settle2048({ id: idOf(2), moves, left: false, imported: false, at: 5 }, Date.now())
    act(() => {
      store2048('ana', new Map(), {
        games: encodeKept2048(game ? [game] : []),
        rev: 1,
        rewound: false,
      })
    })
    expect(await rows()).toEqual(shown(replay2048(idOf(2), moves).cells))
  })

  it('goes on in memory when the browser refuses to save', async () => {
    const moves = movesOf(2, 30)
    save2048(idOf(2), savedOf(2, moves.slice(0, 20)))
    open()
    await board()
    vi.stubGlobal(
      'localStorage',
      new Proxy(localStorage, {
        get(storage, name) {
          if (name === 'setItem') {
            return () => {
              throw new Error('full')
            }
          }
          const value = Reflect.get(storage, name)
          return typeof value === 'function' ? value.bind(storage) : value
        },
      }),
    )
    for (const move of moves.slice(20)) key(KEYS[move as Letter])
    expect(await rows()).toEqual(shown(replay2048(idOf(2), moves).cells))
    expect(screen.getByText('This browser is not saving your games')).toBeTruthy()
  })

  it('does not put away a game that another tab has finished', async () => {
    const whole = movesOf(1)
    save2048(idOf(1), savedOf(1, whole.slice(0, 20), { state: 'open' }))
    open()
    await board()
    const text = JSON.parse(localStorage.getItem(`2048:${idOf(1)}`) ?? '')
    const end = JSON.stringify({ ...text, m: whole, n: whole.length, o: 'over' })
    localStorage.setItem(`2048:${idOf(1)}`, end)
    fireEvent.click(screen.getByRole('button', { name: 'New game' }))
    expect(localStorage.getItem(`2048:${idOf(1)}`)).toBe(end)
    expect(await rows()).toEqual(shown(replay2048(idOf(1), whole).cells))
  })

  it('keeps the size of the board when it ends', async () => {
    const wide = { matches: true, addEventListener() {}, removeEventListener() {} }
    vi.stubGlobal('matchMedia', () => wide)
    vi.stubGlobal('innerWidth', 1920)
    vi.stubGlobal('innerHeight', 1080)
    changeSettings({ zoom2048: '150' })
    const moves = movesOf(1)
    save2048(idOf(1), savedOf(1, moves.slice(0, -1), { state: 'open' }))
    open()
    await board()
    const zoom = () => document.documentElement.style.getPropertyValue('--zoom')
    expect(zoom()).toBe('1.5')
    key(KEYS[moves.at(-1) as Letter])
    await screen.findByText('No moves left')
    expect(zoom()).toBe('1.5')
  })

  it('leaves the keys to the switch while it is open', async () => {
    save2048(idOf(2), savedOf(2, movesOf(2, 20)))
    open()
    await board()
    fireEvent.click(screen.getByRole('button', { name: '2048, switch game' }))
    const link = screen.getByRole('link', { name: 'Word archive' })
    for (const name of Object.values(KEYS)) fireEvent.keyDown(link, { key: name })
    expect(playing()[1]?.n).toBe(20)
  })

  it('offers another open game once this one has ended', async () => {
    const moves = movesOf(1)
    save2048(idOf(2), savedOf(2, movesOf(2, 40), { at: 5 }))
    save2048(idOf(1), savedOf(1, moves.slice(0, -1), { state: 'open', at: 9 }))
    open()
    await board()
    expect(screen.queryByText(/Go on with your other game/)).toBeNull()
    key(KEYS[moves.at(-1) as Letter])
    fireEvent.click(await screen.findByRole('button', { name: /^Go on with your other game/ }))
    expect(await rows()).toEqual(shown(replay2048(idOf(2), movesOf(2, 40)).cells))
  })

  it('keeps up with keys that come faster than the tiles move', async () => {
    const moves = movesOf(2, 25)
    save2048(idOf(2), savedOf(2, moves.slice(0, 20)))
    open()
    await board()
    for (const move of moves.slice(20)) key(KEYS[move as Letter])
    await waitFor(async () => expect(await rows()).toEqual(shown(replay2048(idOf(2), moves).cells)))
  })
})

describe('the switch between the games', () => {
  const name = (game: string) => screen.findByRole('button', { name: `${game}, switch game` })
  async function change(from: string, to: string) {
    fireEvent.click(await name(from))
    fireEvent.click(screen.getByRole('link', { name: to }))
    await name(to)
  }

  it('leads to the other game and back to the puzzle that was open', async () => {
    const router = open('/words/play/past/7')
    await screen.findByRole('group', { name: 'Keyboard' })
    await change('Word archive', '2048')
    expect(router.state.location.pathname).toBe('/2048')
    await board()
    await change('2048', 'Word archive')
    expect(router.state.location.pathname).toBe('/words/play/past/7')
  })

  it.each(['/stats', '/friends', '/settings', '/account', '/about', '/privacy'])(
    'stays on the same kind of page: %s',
    async (path) => {
      answers['/api/me'] = { account: null, open: true, human: null }
      const router = open(`/words${path}`)
      await change('Word archive', '2048')
      expect(router.state.location.pathname).toBe(`/2048${path}`)
      await change('2048', 'Word archive')
      expect(router.state.location.pathname).toBe(`/words${path}`)
    },
  )

  it('does not lead back into a room that was left', async () => {
    const router = open('/words/r/ABCDEF')
    for (const path of ['/words/play/past/8', '/words/r/ABCDEF', '/2048']) {
      await act(() => router.navigate(path))
    }
    await change('2048', 'Word archive')
    expect(router.state.location.pathname).toBe('/words/play/past/8')
  })

  it('closes with Escape, and by a click elsewhere', async () => {
    open('/2048/stats')
    const button = await name('2048')
    fireEvent.click(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(button.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(button)
    fireEvent.pointerDown(document.body)
    expect(button.getAttribute('aria-expanded')).toBe('false')
  })

  it('stands in the menu of a word puzzle too, where a phone hides the bar', async () => {
    const router = open('/words/play/past/7')
    await screen.findByRole('group', { name: 'Keyboard' })
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    const games = screen.getByRole('navigation', { name: 'Games' })
    fireEvent.click(within(games).getByRole('link', { name: '2048' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/2048'))
  })
})

describe('pages inside 2048', () => {
  it.each([
    '/2048',
    '/2048/stats',
    '/2048/friends',
    '/2048/settings',
    '/2048/account',
    '/2048/about',
    '/2048/privacy',
    '/2048/nothing',
  ])('have only links that stay there: %s', async (path) => {
    answers['/api/me'] = { account: null, open: true, human: null }
    open(path)
    await screen.findByRole('button', { name: '2048, switch game' })
    await waitFor(() => expect(document.querySelector('main')?.textContent).toBeTruthy())
    const ways = [...document.querySelectorAll('a[href^="/"]')]
      // The switch is the one way out.
      .filter((link) => !link.closest('.switcher, [aria-label="Games"]'))
      .map((link) => link.getAttribute('href') ?? '')
    expect(ways.length).toBeGreaterThan(3)
    expect(ways.filter((href) => !/^\/2048(\/|$)/.test(href))).toEqual([])
  })

  it('show the statistics of games that count', async () => {
    save2048(idOf(1), savedOf(1, movesOf(1), { score: 20_000, top: 11, at: 1 }))
    save2048(idOf(2), savedOf(2, movesOf(2), { score: 1000, top: 7, at: 2 }))
    save2048(idOf(3), savedOf(3, movesOf(3, 9), { state: 'left', at: 3 }))
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: 1 })
    open('/2048/stats')
    const figure = async (name: string) =>
      (await screen.findByText(name, { selector: 'dt' })).nextSibling?.textContent
    expect(await figure('Best score')).toBe('20,000')
    expect(await figure('Highest tile')).toBe('2048')
    expect(await figure('Average score')).toBe('10,500')
    expect(await figure('Games')).toBe('2')
    expect(await figure('Reached 2048')).toBe('150% of games')
    expect(screen.getByRole('heading', { name: 'Scores over time' })).toBeTruthy()
    expect(screen.getByText('1024: 0 games')).toBeTruthy()
  })

  it('compare friends by the figures of 2048', async () => {
    setAccount({ id: 'ana', name: 'Ana', username: 'ana' })
    const words = {
      points: 0,
      played: 0,
      won: 0,
      guesses: 0,
      streak: 0,
      roomsPlayed: 0,
      roomsWon: 0,
    }
    const circle: Circle = {
      you: { username: 'ana', name: 'Ana', ...words },
      friends: [{ username: 'ben', name: 'Ben', ...words }],
      asked: [],
      waiting: [],
      declined: [],
      rooms: [],
      open: [],
      showRooms: true,
    }
    const figures: Board2048 = {
      you: {
        username: 'ana',
        name: 'Ana',
        week: 500,
        best: 9000,
        top: 9,
        total: 90_000,
        played: 10,
        rooms: 2,
      },
      friends: [
        {
          username: 'ben',
          name: 'Ben',
          week: 800,
          best: 4000,
          top: 8,
          total: 4000,
          played: 1,
          rooms: 0,
        },
      ],
    }
    answers['/api/friends'] = circle
    answers['/api/friends/boards/2048'] = figures
    open('/2048/friends')
    const table = await screen.findByRole('table', { name: 'Leaderboard' })
    const names = () =>
      within(table)
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getByRole('rowheader').textContent)
    expect(names()).toEqual(['Ben', 'You'])
    fireEvent.click(within(table).getByRole('button', { name: 'Best score' }))
    expect(names()).toEqual(['You', 'Ben'])
    expect(table.textContent).toContain('512')
    expect(screen.getByLabelText('Add by username')).toBeTruthy()
  })

  it('have settings of their own, without those of the words', async () => {
    open('/2048/settings')
    fireEvent.click(await screen.findByRole('radio', { name: 'Shown' }))
    expect(document.documentElement.dataset.pad).toBe('on')
    fireEvent.click(screen.getByRole('radio', { name: 'Jump' }))
    expect(document.documentElement.dataset.motion).toBe('off')
    expect(screen.queryByText('Hard mode for new games')).toBeNull()
  })
})
