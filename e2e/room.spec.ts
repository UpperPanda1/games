import { type Browser, expect, type Page, test, type WebSocketRoute } from '@playwright/test'
import { checkFit, checkScreen, guess } from './helpers.ts'

// Real words that no room list holds, so none of them can be the answer by chance.
const ANA = ['salet', 'roate', 'soare', 'oater', 'raile', 'tarse']
const BEN = ['reast', 'tares', 'lares', 'rales', 'toeas', 'aeros']

test('two people play a room, and a refresh loses nothing', async ({
  page: ana,
  browser,
}, info) => {
  let network = Promise.resolve()
  const lines: WebSocketRoute[] = []
  await ana.routeWebSocket(/\/api\/rooms\//, async (line) => {
    await network
    line.connectToServer()
    lines.push(line)
  })
  await ana.goto('/words/rooms')
  await ana.getByLabel('Your name').fill('Ana')
  await ana.getByText('Easy words').click()
  await ana.getByText('3', { exact: true }).click()
  await checkScreen(ana, info, 'rooms')
  await ana.getByRole('button', { name: 'Create room' }).click()
  await expect(ana.getByRole('button', { name: 'Start' })).toBeDisabled()

  const ben = await join(browser, ana, 'Benedetta-Maximilian')
  await expect(ana.getByText('Benedetta-Maximilian')).toBeVisible()
  await checkScreen(ana, info, 'room-lobby')

  // A locked room keeps new people out, and someone removed stays out.
  await ana.getByRole('button', { name: 'Lock room' }).click()
  await expect(ana.getByText('Locked. Nobody new can join.')).toBeVisible()
  const cleo = await (await browser.newContext()).newPage()
  await cleo.goto(ana.url())
  await cleo.getByLabel('Your name').fill('Cleo')
  await cleo.getByRole('button', { name: 'Join' }).click()
  await expect(cleo.getByRole('heading', { name: 'This room is locked' })).toBeVisible()
  await ana.getByRole('button', { name: 'Unlock room' }).click()
  await cleo.getByRole('button', { name: 'Try again' }).click()
  await ana.getByRole('button', { name: 'Remove Cleo' }).click()
  await checkScreen(ana, info, 'room-remove')
  await ana.getByRole('button', { name: 'Remove for good' }).click()
  await expect(
    cleo.getByRole('heading', { name: 'You are not in this room any more' }),
  ).toBeVisible()
  await ana.getByRole('button', { name: 'Start' }).click()

  const others = ana.getByRole('list', { name: 'Other players' })
  await expect(ana.getByRole('group', { name: 'Keyboard' })).toBeVisible()
  for (const word of BEN.slice(0, 2)) await guess(ben, word)
  await expect(others.getByText('2 of 6 guesses')).toBeAttached()
  await guess(ana, ANA[0] ?? '')
  await expect(ana.getByRole('img', { name: /^Guess 1/ })).toBeVisible()
  await checkFit(ana)
  await checkScreen(ana, info, 'room-playing')
  await ana.getByRole('button', { name: 'Players' }).click()
  await checkScreen(ana, info, 'room-players')
  await ana.keyboard.press('Escape')

  // Without a connection, all keys stay in reach.
  let restore = () => {}
  network = new Promise((resolve) => {
    restore = resolve
  })
  for (const line of lines) await line.close()
  await expect(ana.getByRole('alert')).toBeVisible()
  await checkFit(ana)
  await checkScreen(ana, info, 'room-lost')
  restore()

  await ana.reload()
  await expect(ana.getByRole('img', { name: /^Guess 1/ })).toBeVisible()
  await ben.context().setOffline(true)
  await ben.context().setOffline(false)

  for (const word of ANA.slice(1)) await guess(ana, word)
  await expect(ana.getByText('Out of guesses')).toBeVisible()
  await expect(ana.getByText(/The word was/)).toHaveCount(0)
  await checkScreen(ana, info, 'room-waiting')

  for (const word of BEN.slice(2, 5)) await guess(ben, word)
  await guess(ben, BEN[5] ?? '', true)
  await expect(ana.getByText(/The word was/)).toBeVisible()
  await checkScreen(ana, info, 'room-reveal')

  await ben.getByRole('button', { name: 'Leave' }).click()
  await ana.getByRole('button', { name: 'Go on now' }).click()
  await expect(ana.getByRole('heading', { name: 'The game ended early' })).toBeVisible()
  await checkScreen(ana, info, 'room-results')
})

test('a room that is not there', async ({ page }) => {
  await page.goto('/words/r/ZZZZZZ')
  await page.getByLabel('Your name').fill('Ana')
  await page.getByRole('button', { name: 'Join' }).click()
  await expect(page.getByRole('heading', { name: 'This room is closed' })).toBeVisible()
})

/** Opens the room's link in a separate browser profile. */
async function join(browser: Browser, host: Page, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.goto(host.url())
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Join' }).click()
  await expect(page.getByText(/to start$/)).toBeVisible()
  return page
}
