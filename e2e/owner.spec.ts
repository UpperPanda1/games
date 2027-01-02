import { expect, test } from '@playwright/test'
import { checkScreen } from './helpers.ts'

test('the owner corrects a day and switches the puzzles off and on', async ({
  page,
  browser,
}, info) => {
  const visitor = await (await browser.newContext()).newPage()
  await visitor.goto('/words/archive')
  await expect(visitor.getByRole('heading', { name: 'Archive' })).toBeVisible()

  await page.goto('/admin')
  await page.getByLabel('Key').fill('not the key at all')
  await page.getByRole('button', { name: 'Open' }).click()
  await expect(page.getByText('That is not the key')).toBeVisible()
  await page.getByLabel('Key').fill('only-for-this-computer')
  await page.getByRole('button', { name: 'Open' }).click()
  await expect(page.getByRole('heading', { name: 'Add a day' })).toBeVisible()
  await checkScreen(page, info, 'owner')
  await page.setViewportSize({ width: 360, height: 640 })
  await checkScreen(page, info, 'owner-phone')

  // The same word again, so that the test leaves the puzzles as they were.
  await page.getByText('Correct an older day instead').click()
  await page.getByLabel('Puzzle number').fill('0')
  await page.getByLabel('Word', { exact: true }).fill('cigar')
  await page.getByLabel('The word again').fill('cigar')
  await page.getByRole('button', { name: 'Save #0' }).click()
  await expect(page.getByText('#0 already has a word, which this replaces. Go on?')).toBeVisible()
  await page.getByRole('button', { name: 'Yes, use it' }).click()
  await expect(page.getByText('Saved #0')).toBeVisible()

  await page.getByRole('button', { name: 'Switch the puzzles off' }).click()
  await page.getByRole('button', { name: 'Yes, switch them off' }).click()
  await expect(page.getByRole('button', { name: 'Switch the puzzles on' })).toBeVisible()
  try {
    // Someone new, and someone whose device has a copy that is due for a refresh.
    const newcomer = await (await browser.newContext()).newPage()
    await newcomer.goto('/words/archive')
    await expect(newcomer.getByText('These puzzles are not available.')).toBeVisible()
    await visitor.evaluate(() => {
      const [, body] = localStorage.getItem('pack:past')?.split(' ') ?? []
      localStorage.setItem('pack:past', `1 ${body}`)
    })
    await visitor.reload()
    await expect(visitor.getByText('These puzzles are not available.')).toBeVisible()
    expect(await visitor.evaluate(() => localStorage.getItem('pack:past'))).toBeNull()

    await newcomer.goto('/words/rooms')
    await newcomer.getByLabel('Your name').fill('Ana')
    await newcomer.getByRole('button', { name: 'Create room' }).click()
    await expect(newcomer.getByRole('alert')).toBeVisible()
    await newcomer.getByText('Easy words', { exact: true }).click()
    await newcomer.getByRole('button', { name: 'Create room' }).click()
    await expect(newcomer).toHaveURL(/\/r\/[A-Z0-9]{6}$/)
  } finally {
    await page.getByRole('button', { name: 'Switch the puzzles on' }).click()
    await expect(page.getByRole('button', { name: 'Switch the puzzles off' })).toBeVisible()
  }
  await visitor.getByRole('button', { name: 'Try again' }).click()
  await expect(visitor.getByRole('heading', { name: 'Archive' })).toBeVisible()
})
