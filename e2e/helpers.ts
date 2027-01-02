import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test'
import { answerAt, decodePack } from '../packages/core/src/index.ts'

/** The real answers, as the page itself gets them. */
export async function answersFrom(page: Page): Promise<string[]> {
  const pack = decodePack(await (await page.request.get('/api/packs/past')).text())
  return Array.from({ length: pack.count }, (_, no) => answerAt(pack, no) ?? '')
}

/** Opens a puzzle, and waits until it takes letters and can judge a word. */
export async function openPuzzle(page: Page, no: number) {
  await page.goto(`/words/play/past/${no}`, { waitUntil: 'networkidle' })
  await expect(page.getByRole('group', { name: 'Keyboard' })).toBeVisible()
}

/** Types a word, and waits for its row to be marked unless it should be refused. */
export async function guess(page: Page, word: string, refused = false) {
  const marked = page.getByRole('img', { name: /^Guess \d/ })
  const before = await marked.count()
  await page.keyboard.type(word)
  await page.keyboard.press('Enter')
  if (!refused) await expect(marked).toHaveCount(before + 1)
}

/** The whole game is in view without scrolling, with the keyboard right below the board. */
export async function checkFit(page: Page): Promise<{ tile: number; key: number }> {
  const box = async (locator: Locator) => {
    await expect(locator).toBeInViewport({ ratio: 1 })
    return (await locator.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
  }
  const board = await box(page.getByRole('group', { name: 'Board', exact: true }))
  const keyboard = await box(page.getByRole('group', { name: 'Keyboard' }))
  const between = keyboard.y - (board.y + board.height)
  expect(between, 'gap between board and keyboard').toBeGreaterThanOrEqual(8)
  expect(between, 'gap between board and keyboard').toBeLessThanOrEqual(12)
  const extra = await page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
  )
  expect(extra, 'scrolling down').toBe(0)
  // Only a game of one's own has these buttons, not a room.
  const steps = page.getByRole('navigation', { name: 'Other puzzles' })
  if (await steps.isVisible()) {
    const edges = await steps.locator(':scope > *').evaluateAll((buttons) => {
      const boxes = buttons.map((button) => button.getBoundingClientRect())
      return {
        left: Math.min(...boxes.map((b) => b.left)),
        right: Math.max(...boxes.map((b) => b.right)),
        top: Math.min(...boxes.map((b) => b.top)),
        bottom: Math.max(...boxes.map((b) => b.bottom)),
      }
    })
    expect(edges.left, 'left side of the board').toBeCloseTo(board.x, 0)
    expect(edges.right, 'right side of the board').toBeCloseTo(board.x + board.width, 0)
    expect(edges.bottom - edges.top, 'one row of buttons').toBeLessThanOrEqual(36)
    const date = await box(page.getByText(/^\d+ \w+ \d{4}$/))
    expect(edges.top - (date.y + date.height), 'space above').toBeGreaterThanOrEqual(8)
  }
  const key = await box(page.getByRole('button', { name: /^q(,|$)/ }))
  return { tile: (board.height - 25) / 6, key: key.height }
}

/** Every screen has to pass this: no accessibility errors, and nothing wider than the window. */
export async function checkScreen(page: Page, info: TestInfo, name: string) {
  // Wait for the last tile, or its half-turned colors would be judged.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await page.evaluate(() => document.fonts.ready)
  const path = `test-results/screens/${name}-${info.project.name}.png`
  await page.screenshot({ path })
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(extra, 'sideways scrolling').toBe(0)
}

/** Every device sits in a network of its own, or the limits on accounts would stop the tests. */
export const elsewhere = () => ({ 'cf-connecting-ip': `10.0.0.${Math.random()}` })

export const PASSWORD = 'correct horse battery'
export const nameFor = (what: string, info: TestInfo) =>
  `${what}_${info.project.name}_${Date.now() % 100_000}`.slice(0, 20)

/** From the account page to a new account. */
export async function signUp(page: Page, username: string) {
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Password again').fill(PASSWORD)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible()
}
