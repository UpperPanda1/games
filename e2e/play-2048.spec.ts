import { expect, type Page, test } from '@playwright/test'
import { type Direction, highestTile, move2048, replay2048 } from '../packages/core/src/index.ts'
import { checkScreen, elsewhere, nameFor, PASSWORD, signUp } from './helpers.ts'

const KEYS: Record<Direction, string> = {
  u: 'ArrowUp',
  r: 'ArrowRight',
  d: 'ArrowDown',
  l: 'ArrowLeft',
}
const idOf = (n: number) => n.toString(16).padStart(16, '0')

/** The moves of a game with this number, until its end or `most` moves. */
function movesOf(n: number, most = 100_000): string {
  let position = replay2048(idOf(n), '')
  while (position.moves.length < most) {
    const at = position
    const order = ['l', 'd', 'r', 'u'] as const
    const step = order.map((direction) => move2048(idOf(n), at, direction)).find(Boolean)
    if (!step) break
    position = step.position
  }
  return position.moves
}

/** Puts games into the browser before the page opens, as if they had been played there. */
async function keep(page: Page, games: readonly { n: number; most?: number; less?: number }[]) {
  const entries = games.map(({ n, most, less = 0 }, i) => {
    const all = movesOf(n, most)
    const moves = all.slice(0, all.length - less)
    const { cells, score } = replay2048(idOf(n), moves)
    const o = most === undefined && less === 0 ? 'over' : 'open'
    const at = Date.parse('2026-12-01T12:00:00Z') + i * 3_600_000
    const figures = { n: moves.length, p: score, t: highestTile(cells), at }
    return [`2048:${idOf(n)}`, JSON.stringify({ m: moves, o, ...figures })] as const
  })
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('kept')) return
    sessionStorage.setItem('kept', '1')
    for (const [key, text] of entries) localStorage.setItem(key, text)
  }, entries)
}

const board = (page: Page) => page.getByRole('group', { name: 'Board', exact: true })
const rows = (page: Page) =>
  board(page)
    .getByRole('img')
    .evaluateAll((all) => all.map((row) => row.getAttribute('aria-label')))

/** Nothing scrolls, and the whole board is between the bars. */
async function checkFit2048(page: Page): Promise<number> {
  await expect(board(page)).toBeInViewport({ ratio: 1 })
  const extra = await page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
  )
  expect(extra, 'scrolling down').toBe(0)
  const box = await board(page).boundingBox()
  const nav = page.getByRole('navigation', { name: 'Main' })
  const bar = (await nav.isVisible()) ? await nav.boundingBox() : null
  if (box && bar && bar.y > box.y) expect(box.y + box.height).toBeLessThanOrEqual(bar.y)
  expect(box?.width).toBeCloseTo(box?.height ?? 0, 0)
  return box?.width ?? 0
}

test('a game is played by key, saved, and ends', async ({ page }, info) => {
  await keep(page, [{ n: 1, less: 3 }, ...[2, 3].map((n) => ({ n }))])
  await page.goto('/2048')
  await checkFit2048(page)
  const all = movesOf(1)
  for (const move of all.slice(-3)) await page.keyboard.press(KEYS[move as Direction])
  await expect(page.getByText(/^No moves left/)).toBeVisible()
  await checkFit2048(page)
  await checkScreen(page, info, '2048-over')
  const { cells } = replay2048(idOf(1), all)
  const last = cells.slice(12).map((level) => 2 ** level)
  expect((await rows(page))[3]).toBe(`Row 4: ${last.join(', ')}`)

  await page.getByRole('button', { name: 'New game' }).click()
  await expect(page.getByText('Join equal tiles to reach 2048')).toBeVisible()
  for (const key of Object.values(KEYS)) await page.keyboard.press(key)
  const before = await rows(page)
  await page.reload()
  await expect(board(page)).toBeVisible()
  expect(await rows(page)).toEqual(before)
  await checkScreen(page, info, '2048-start')
})

test('a swipe moves the tiles and not the page', async ({ page }) => {
  await keep(page, [{ n: 2, most: 30 }])
  await page.goto('/2048')
  await expect(board(page)).toBeVisible()
  const box = (await board(page).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  const before = await rows(page)
  for (const [dx, dy] of [
    [90, 0],
    [0, 90],
    [-90, 0],
    [0, -90],
  ] as const) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 5 })
    await page.mouse.up()
  }
  expect(await rows(page)).not.toEqual(before)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  // What a real finger would do on a phone is decided by this.
  const action = await board(page).evaluate((element) => {
    const area = element.parentElement
    return area && getComputedStyle(area).touchAction
  })
  expect(action).toBe('pinch-zoom')
})

test('a real finger moves the tiles, slowly and with a flick', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'needs a touch screen that can be steered')
  await keep(page, [{ n: 2, most: 30 }])
  await page.goto('/2048')
  const box = (await board(page).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dx = 0, dy = 0) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx, y: y + dy }],
    })
  const count = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('2048:')) ?? ''
      return JSON.parse(localStorage.getItem(key) ?? '{}').n as number
    })
  const all = movesOf(2, 40).slice(30)
  const ways = { u: [0, -1], r: [1, 0], d: [0, 1], l: [-1, 0] } as const
  for (const [i, move] of [...all].entries()) {
    const [dx, dy] = ways[move as Direction]
    await touch('touchStart')
    // Every second one is a flick: the browser hears of one step only.
    const steps = i % 2 === 0 ? [10, 20, 30, 60, 90] : [70]
    for (const far of steps) await touch('touchMove', dx * far, dy * far)
    await touch('touchEnd')
    await expect.poll(count, `after ${move}, number ${i + 1}`).toBe(31 + i)
  }
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('tiles slide without script, and jump when that is asked for', async ({ page }) => {
  await keep(page, [{ n: 2, most: 30 }])
  await page.goto('/2048')
  await expect(board(page)).toBeVisible()
  const next = replay2048(idOf(2), movesOf(2, 31))
  const running = () =>
    page.evaluate(
      (key) => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key }))
        return new Promise<string[]>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              done(
                document
                  .getAnimations()
                  .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes())
                  .flatMap((frame) => Object.keys(frame)),
              ),
            ),
          ),
        )
      },
      KEYS[next.moves.at(-1) as Direction],
    )
  const allowed = new Set(['offset', 'easing', 'composite', 'computedOffset'])
  const changed = new Set((await running()).filter((name) => !allowed.has(name)))
  expect(changed.size).toBeGreaterThan(0)
  for (const name of changed) expect(['translate', 'scale', 'opacity']).toContain(name)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForTimeout(300)
  for (const key of Object.values(KEYS)) {
    await page.keyboard.press(key)
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
  }
})

test('the board fits windows of every size', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own sizes')
  await keep(page, [{ n: 4, most: 200 }])
  await page.goto('/2048')
  for (const [width, height, least] of [
    [360, 640, 328],
    [375, 553, 300],
    [390, 664, 340],
    [667, 331, 290],
    [844, 390, 340],
    [400, 480, 230],
    [768, 1024, 460],
    [1280, 650, 440],
    [1280, 800, 460],
    [1920, 950, 460],
  ] as const) {
    await page.setViewportSize({ width, height })
    expect(await checkFit2048(page), `${width}x${height}`).toBeGreaterThanOrEqual(least)
    await page.screenshot({ path: `test-results/screens/2048-${width}x${height}.png` })
  }
})

test('the zoom makes the board larger and keeps its place', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'needs a mouse and space')
  await keep(page, [{ n: 4, most: 200 }])
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('/2048')
  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  const place = await zoomIn.boundingBox()
  let size = await checkFit2048(page)
  while (await zoomIn.isEnabled()) {
    await zoomIn.click()
    const next = await checkFit2048(page)
    expect(next).toBeGreaterThan(size)
    expect(await zoomIn.boundingBox()).toEqual(place)
    size = next
  }
  expect(size).toBeGreaterThan(800)
  await checkScreen(page, info, '2048-zoomed')
})

for (const palette of ['green', 'blue'])
  for (const theme of ['dark', 'light'])
    for (const contrast of palette === 'green' ? ['normal', 'high'] : ['normal'])
      test(`every tile can be read: ${palette}, ${theme}, ${contrast}`, async ({ page }, info) => {
        await page.addInitScript(
          (settings) => localStorage.setItem('settings', JSON.stringify(settings)),
          { palette, theme, contrast, pad: contrast === 'high' ? 'on' : 'off' },
        )
        await keep(page, [{ n: 4, most: 200 }])
        await page.goto('/2048')
        await expect(board(page)).toBeVisible()
        await checkFit2048(page)
        // No short game has all of them, so the tiles that are there take their turns.
        await page.evaluate(() => {
          document.querySelectorAll<HTMLElement>('[data-level]').forEach((tile, i) => {
            const level = (i % 13) + 1
            tile.dataset.level = String(Math.min(level, 11))
            tile.textContent = String(2 ** level)
            tile.dataset.digits = String(tile.textContent.length)
          })
        })
        await checkScreen(page, info, `2048-${palette}-${theme}-${contrast}`)
      })

test('statistics, settings and the pages about the site', async ({ page }, info) => {
  await keep(
    page,
    Array.from({ length: 40 }, (_, i) => ({ n: i + 10 })),
  )
  await page.goto('/2048/stats')
  await expect(page.getByRole('heading', { name: 'Scores over time' })).toBeVisible()
  await checkScreen(page, info, '2048-stats')
  await page.getByRole('heading', { name: 'Best games' }).scrollIntoViewIfNeeded()
  await page.screenshot({
    path: `test-results/screens/2048-stats-all-${info.project.name}.png`,
    fullPage: true,
  })
  for (const name of ['settings', 'about', 'privacy', 'friends', 'account']) {
    await page.goto(`/2048/${name}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await checkScreen(page, info, `2048-${name}`)
  }
})

test('the switch leads to the other game and back', async ({ page }, info) => {
  await page.goto('/2048')
  await page.getByRole('button', { name: '2048, switch game' }).click()
  await checkScreen(page, info, 'switch')
  await page.getByRole('link', { name: 'Word archive' }).click()
  await expect(page.getByRole('group', { name: 'Keyboard' })).toBeVisible()
  const puzzle = new URL(page.url()).pathname
  const menu = page.getByRole('button', { name: 'Menu' })
  if (await menu.isVisible()) {
    await menu.click()
    await checkScreen(page, info, 'switch-menu')
    await page.getByRole('navigation', { name: 'Games' }).getByText('2048').click()
  } else {
    await page.getByRole('button', { name: 'Word archive, switch game' }).click()
    await page.getByRole('link', { name: '2048' }).click()
  }
  await expect(board(page)).toBeVisible()
  // By keyboard alone.
  await page.getByRole('button', { name: '2048, switch game' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Word archive' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(puzzle)
})

test('a game goes on after the network is gone', async ({ page, context }) => {
  await page.goto('/2048')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await expect(board(page)).toBeVisible()
  for (const key of Object.values(KEYS)) await page.keyboard.press(key)
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => /^2048:/.test(k)))).toBe(
    true,
  )
})

test('an account has its games on two devices, and friends see them', async ({ browser }, info) => {
  const device = async () => (await browser.newContext({ extraHTTPHeaders: elsewhere() })).newPage()
  const [one, two, ben] = [await device(), await device(), await device()]
  const [ana, other] = [nameFor('mia', info), nameFor('leo', info)]

  await keep(one, [{ n: 21 }, { n: 22, most: 60 }])
  await one.goto('/2048/account')
  await signUp(one, ana)
  await one.getByRole('button', { name: 'Add 2 games' }).click()
  await expect(one.getByText('All your games are saved')).toBeVisible()

  await two.goto('/2048/account')
  await two.getByLabel('Username').fill(ana)
  await two.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await two.keyboard.press('Enter')
  await expect(two.getByRole('heading', { name: 'Account', exact: true })).toBeVisible()
  await two.goto('/2048')
  const { cells } = replay2048(idOf(22), movesOf(22, 60))
  const first = cells.slice(0, 4).map((level) => (level === 0 ? 'empty' : 2 ** level))
  await expect(board(two).getByRole('img').first()).toHaveAttribute(
    'aria-label',
    `Row 1: ${first.join(', ')}`,
  )
  await two.goto('/2048/stats')
  await expect(two.getByText('Best score')).toBeVisible()

  await ben.goto('/2048/account')
  await signUp(ben, other)
  await ben.goto(`/2048/friends?add=${ana}`)
  await ben.getByRole('button', { name: 'Send request' }).click()
  await one.goto('/2048/friends')
  await one.getByRole('button', { name: `Accept ${other}` }).click()
  const table = one.getByRole('table', { name: 'Leaderboard' })
  await expect(table.getByRole('row')).toHaveCount(3)
  const score = replay2048(idOf(21), movesOf(21)).score.toLocaleString('en')
  await expect(table.getByRole('row', { name: /You/ })).toContainText(score)
  await checkScreen(one, info, '2048-board')
})
