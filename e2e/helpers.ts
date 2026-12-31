import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, type TestInfo } from '@playwright/test'
import { answerAt, decodePack } from '../packages/core/src/index.ts'

/** The real answers, as the page itself gets them. */
export async function answersFrom(page: Page): Promise<string[]> {
  const pack = decodePack(await (await page.request.get('/api/packs/past')).text())
  return Array.from({ length: pack.count }, (_, no) => answerAt(pack, no) ?? '')
}

/** Opens a puzzle, and waits until it takes letters and can judge a word. */
export async function openPuzzle(page: Page, no: number) {
  await page.goto(`/play/past/${no}`, { waitUntil: 'networkidle' })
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
