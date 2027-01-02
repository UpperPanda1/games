import { type Browser, expect, type Page, test } from '@playwright/test'
import {
  answersFrom,
  checkScreen,
  elsewhere,
  guess,
  nameFor,
  openPuzzle,
  signUp,
} from './helpers.ts'

test.use({ extraHTTPHeaders: async ({ browserName: _ }, use) => use(elsewhere()) })

async function person(browser: Browser, username: string, name: string): Promise<Page> {
  const context = await browser.newContext({ extraHTTPHeaders: elsewhere() })
  const page = await context.newPage()
  await page.goto('/words/account')
  await signUp(page, username)
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByRole('button', { name: 'Save name' })).toBeDisabled()
  return page
}

/** Finishes puzzles, and waits until the server has them. */
async function play(page: Page, results: Record<number, string[]>) {
  for (const [no, words] of Object.entries(results)) {
    await openPuzzle(page, Number(no))
    const sent = page.waitForResponse((response) => response.url().endsWith('/api/sync/past'))
    for (const word of words) await guess(page, word)
    expect((await sent).status()).toBe(200)
  }
}

test('two people become friends, share a leaderboard and meet in a room', async ({
  page: visitor,
  browser,
}, info) => {
  const [anas, bens] = [nameFor('ana', info), nameFor('ben', info)]
  const ana = await person(browser, anas, 'Ana')
  const ben = await person(browser, bens, 'Benedetta-Maximilian')
  const answers = await answersFrom(ana)
  const answer = (no: number) => answers[no] ?? ''

  await ana.goto('/words/friends')
  await expect(ana.getByRole('heading', { name: 'No friends yet' })).toBeVisible()
  await checkScreen(ana, info, 'friends-none')

  // Ana's link, opened by someone without an account, and then by Ben.
  await visitor.goto(`/words/friends?add=${anas}`)
  await expect(visitor.getByRole('heading', { name: `${anas} wants to be friends` })).toBeVisible()
  await checkScreen(visitor, info, 'friends-invited')
  await ben.goto(`/words/friends?add=${anas}`)
  await ben.getByRole('button', { name: 'Send request' }).click()
  await expect(ben.getByRole('heading', { name: 'Waiting for an answer' })).toBeVisible()

  await ana.reload()
  await expect(ana.getByRole('heading', { name: 'Someone wants to be friends' })).toBeVisible()
  await expect(ana.getByRole('link', { name: /1 waiting for an answer/ })).toBeVisible()
  await checkScreen(ana, info, 'friends-request')
  await ana.getByRole('button', { name: `Accept ${bens}` }).click()
  await expect(ana.getByRole('heading', { name: 'Friends, 1' })).toBeVisible()

  await play(ana, { 1062: ['crane', answer(1062)], 1063: [answer(1063)] })
  await play(ben, { 1062: [answer(1062)], 1063: ['crane', 'moist', 'dumpy', answer(1063)] })
  await ben.getByRole('button', { name: 'How friends did' }).click()
  await expect(ben.getByText('Solved in 1', { exact: true })).toBeVisible()
  await checkScreen(ben, info, 'friends-result')

  // Ben waits in a room, and Ana finds him there.
  await ben.goto('/words/rooms')
  await ben.getByRole('button', { name: 'Create room' }).click()
  await expect(ben.getByText(/^Your friends see this room/)).toBeVisible()
  await expect(async () => {
    await ana.goto('/words/friends')
    await expect(ana.getByRole('heading', { name: 'Playing now' })).toBeVisible({ timeout: 1000 })
  }).toPass()
  const rows = ana.getByRole('table', { name: 'Leaderboard' }).getByRole('row')
  await expect(rows.nth(1)).toHaveText(/1\s*You\s*11\s*–\s*2 of 2/)
  await expect(rows.nth(2)).toHaveText(/2\s*Benedetta-Maximilian\s*9\s*–\s*2 of 2/)
  await checkScreen(ana, info, 'friends')
  // Out of view on a phone, until the table moves. The names stay where they are.
  await ana.getByRole('button', { name: 'Rooms won' }).click()
  await expect(ana.getByRole('columnheader', { name: 'Rooms won' })).toHaveAttribute(
    'aria-sort',
    'descending',
  )
  await expect(rows.nth(2).getByRole('rowheader')).toBeInViewport({ ratio: 1 })
  // On a phone the names lie under the bar at the bottom here, never over it.
  const covered = await ana.getByRole('navigation', { name: 'Main' }).evaluate((bar) => {
    const { left, top, width } = bar.getBoundingClientRect()
    const places = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
    return places.filter(
      (x) => !bar.contains(document.elementFromPoint(left + width * x, top + 10)),
    )
  })
  expect(covered).toEqual([])
  await checkScreen(ana, info, 'friends-rooms')

  await ana.getByRole('link', { name: 'Join Benedetta-Maximilian' }).click()
  await expect(ana.getByText('Waiting for Benedetta-Maximilian to start')).toBeVisible()
  await ben.getByRole('button', { name: 'Lock room' }).click()
  await expect(ana.getByText('The host has locked the room.')).toBeVisible()
  await checkScreen(ben, info, 'room-friends')
  await ana.getByRole('button', { name: 'Leave' }).click()
  await ben.getByRole('button', { name: 'Leave' }).click()
  await expect(async () => {
    await ana.goto('/words/friends')
    await expect(ana.getByRole('heading', { name: 'Leaderboard' })).toBeVisible()
    await expect(ana.getByRole('heading', { name: 'Playing now' })).toHaveCount(0)
  }).toPass()

  await ana.goto('/words/settings')
  await ana.getByText('Light', { exact: true }).click()
  await ana.goto('/words/friends')
  await expect(ana.getByRole('heading', { name: 'Leaderboard' })).toBeVisible()
  await checkScreen(ana, info, 'friends-light')
  await ana.getByRole('button', { name: 'Remove Benedetta-Maximilian' }).click()
  await checkScreen(ana, info, 'friends-remove')
  await ana.getByRole('button', { name: 'Yes, remove' }).click()
  await expect(ana.getByRole('heading', { name: 'No friends yet' })).toBeVisible()
  await ben.goto('/words/friends')
  await expect(ben.getByRole('heading', { name: 'No friends yet' })).toBeVisible()
})
