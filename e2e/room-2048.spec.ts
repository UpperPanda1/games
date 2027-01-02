import { expect, type Page, test } from '@playwright/test'
import { checkScreen, elsewhere } from './helpers.ts'

const KEYS = ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp']

/** Presses keys in turn until `done` says so. */
async function play(page: Page, done: () => Promise<boolean>) {
  for (let i = 0; i < 60 && !(await done()); i++) {
    for (const key of [...KEYS, ...KEYS]) await page.keyboard.press(key)
  }
}

async function enter(page: Page, url: string, name: string) {
  await page.goto(url)
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Join' }).click()
}

/** People who only sit there: a connection each, and no page. */
async function seat(page: Page, names: string[]) {
  await page.evaluate(async (people) => {
    const code = location.pathname.split('/').at(-1)
    const url = `${location.origin.replace('http', 'ws')}/api/rooms/${code}/socket`
    const sockets = people.map((name) => {
      const socket = new WebSocket(url)
      socket.onopen = () =>
        socket.send(JSON.stringify({ type: 'hello', v: 2048, token: crypto.randomUUID(), name }))
      return socket
    })
    Object.assign(window, { sockets })
  }, names)
}
const everyoneLeaves = (page: Page) =>
  page.evaluate(() => {
    const { sockets } = window as unknown as { sockets: WebSocket[] }
    for (const socket of sockets) socket.send('{"type":"leave"}')
  })

/** Board, scores and the others are in view, and nothing scrolls. Returns the side of the board. */
async function checkFitRoom(page: Page): Promise<number> {
  const board = page.getByRole('group', { name: 'Board', exact: true })
  await expect(board).toBeInViewport({ ratio: 1 })
  await expect(page.getByText('Score', { exact: true })).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('list', { name: 'Other players' })).toBeInViewport({ ratio: 1 })
  const extra = await page.evaluate(() => {
    const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.documentElement
    return Math.max(scrollHeight - clientHeight, scrollWidth - clientWidth)
  })
  expect(extra, 'scrolling').toBe(0)
  return (await board.boundingBox())?.width ?? 0
}

/** The same screen once more in light mode, without leaving the room for the settings. */
async function light(page: Page, look: () => Promise<void>) {
  const paint = (theme: string) =>
    page.evaluate((to) => {
      document.documentElement.dataset.theme = to
    }, theme)
  await paint('light')
  await look()
  await paint('dark')
}

async function create(page: Page, name: string) {
  await page.setExtraHTTPHeaders(elsewhere())
  await page.goto('/2048/rooms')
  await page.getByLabel('Your name').fill(name)
  await page.getByText('Same number of moves', { exact: true }).click()
  await page.getByText('100', { exact: true }).click()
  await page.getByRole('button', { name: 'Create room' }).click()
  await expect(page.getByRole('heading', { name: 'Invite people' })).toBeVisible()
}

test('a game without a clock: playing, watching, leaving and coming back', async ({
  page: ana,
  browser,
}, info) => {
  await ana.goto('/2048/rooms')
  await checkScreen(ana, info, '2048-rooms')
  await ana.getByText('Best score in time', { exact: true }).click()
  await ana.getByText('Other', { exact: true }).click()
  await checkScreen(ana, info, '2048-rooms-time')
  await ana.getByText('Long game', { exact: true }).click()
  await checkScreen(ana, info, '2048-rooms-long')
  await create(ana, 'Ana')
  const url = ana.url()
  expect(url).toMatch(/\/2048\/r\/[A-Z2-9]{7}$/)

  const ben = await (await browser.newContext()).newPage()
  await enter(ben, url, 'Benedetta-Maximilian')
  await expect(ana.getByText('Benedetta-Maximilian')).toBeVisible()
  await checkScreen(ana, info, '2048-room-lobby')
  await light(ana, () => checkScreen(ana, info, '2048-room-lobby-light'))
  await ana.getByRole('button', { name: 'Start' }).click()
  const board = ana.getByRole('group', { name: 'Board', exact: true })
  await expect(board).toBeVisible()

  // The code of this game leads here from the other one too, and into the middle of a round.
  const cleo = await (await browser.newContext({ viewport: ana.viewportSize() })).newPage()
  await enter(cleo, url.replace('/2048/r/', '/words/r/'), 'Cleo')
  await expect(cleo).toHaveURL(url)
  await expect(cleo.getByText('You are watching, and play from the next game')).toBeVisible()

  for (const key of [...KEYS, ...KEYS, ...KEYS]) await ana.keyboard.press(key)
  await checkFitRoom(ana)
  await checkScreen(ana, info, '2048-room-playing')
  const score = async (page: Page) =>
    page.getByText('Score', { exact: true }).locator('+ dd').innerText()
  const reached = await score(ana)
  await expect(cleo.getByRole('button', { name: new RegExp(`^Ana ?${reached}\\b`) })).toBeVisible({
    timeout: 8000,
  })
  await cleo.getByRole('button', { name: /^Ana/ }).click()
  await checkScreen(cleo, info, '2048-room-watching')
  await light(cleo, () => checkScreen(cleo, info, '2048-room-watching-light'))

  await ana.reload()
  await expect(board).toBeVisible()
  expect(await score(ana)).toBe(reached)
  await ana.getByRole('button', { name: 'Leave' }).click()
  await checkScreen(ana, info, '2048-room-leave')
  await ana.getByRole('button', { name: 'Come back later' }).click()
  await expect(ana.getByRole('heading', { name: 'Your open games' })).toBeVisible()
  await checkScreen(ana, info, '2048-rooms-open')
  await ana.getByRole('link', { name: /^Go on/ }).click()
  await expect(board).toBeVisible()
  expect(await score(ana)).toBe(reached)

  const watching = ana.getByText(/^You: /)
  await play(ana, () => watching.isVisible())
  await expect(watching).toBeVisible()
  await checkScreen(ana, info, '2048-room-done')
  await ben.getByRole('button', { name: 'Leave' }).click()
  await ben.getByRole('button', { name: 'Give up' }).click()
  await expect(ana.getByRole('heading', { name: 'Ana wins' })).toBeVisible()
  await checkScreen(ana, info, '2048-room-results')
  await light(ana, () => checkScreen(ana, info, '2048-room-results-light'))
  await expect(ana.getByText('Waiting for one more player')).toBeHidden()
  await ana.getByRole('button', { name: 'Play again' }).click()
  await expect(cleo.getByText('Score', { exact: true })).toBeVisible()
})

test('a race against the clock of the others goes on without a connection', async ({
  page,
}, info) => {
  let network = Promise.resolve()
  const lines: { close(): Promise<void> }[] = []
  await page.routeWebSocket(/\/api\/rooms\//, async (line) => {
    await network
    line.connectToServer()
    lines.push(line)
  })
  await create(page, 'Ana')
  await seat(page, ['Ben'])
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByRole('group', { name: 'Board', exact: true })).toBeVisible()
  let restore = () => {}
  network = new Promise((resolve) => {
    restore = resolve
  })
  for (const line of lines) await line.close()
  await expect(page.getByRole('alert')).toBeVisible()
  for (const key of [...KEYS, ...KEYS, ...KEYS]) await page.keyboard.press(key)
  const score = page.getByText('Score', { exact: true }).locator('+ dd')
  const reached = await score.innerText()
  expect(reached).not.toBe('0')
  await checkFitRoom(page)
  await checkScreen(page, info, '2048-room-lost')
  // The tab is closed before the connection is back. The moves are kept in the browser.
  restore()
  await page.reload()
  await expect(score).toHaveText(reached)
})

test('eight players fit on every window', async ({ page }, info) => {
  await create(page, 'Ana')
  await seat(page, ['Ben', 'Cleo', 'Dario', 'Emmanuelle-Sophia', 'Finn', 'Greta', 'Hanna', 'Ivo'])
  await expect(page.getByRole('heading', { name: 'Players, 8 of 8' })).toBeVisible()
  await checkScreen(page, info, '2048-room-full')
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByRole('group', { name: 'Board', exact: true })).toBeVisible()
  await checkFitRoom(page)
  await checkScreen(page, info, '2048-room-eight')
  if (info.project.name === 'desktop') {
    for (const [width, height, least] of [
      [360, 640, 328],
      [375, 553, 300],
      [390, 664, 340],
      [667, 331, 220],
      [844, 390, 280],
      [768, 1024, 460],
      [1280, 650, 440],
      [1920, 950, 460],
    ] as const) {
      await page.setViewportSize({ width, height })
      expect(await checkFitRoom(page), `${width}x${height}`).toBeGreaterThanOrEqual(least)
      await page.screenshot({ path: `test-results/screens/2048-room-${width}x${height}.png` })
    }
  }
  await play(page, () => page.getByText(/^You: /).isVisible())
  await everyoneLeaves(page)
  await expect(page.getByRole('heading', { name: 'Ana wins' })).toBeVisible()
  await checkScreen(page, info, '2048-room-eight-results')
})
