import { expect, test } from '@playwright/test'
import { answersFrom, checkScreen, guess, openPuzzle } from './helpers.ts'

test('find a day, solve it and see it in the calendar', async ({ page }, info) => {
  await page.goto('/?m=2024-05')
  await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
  await checkScreen(page, info, 'archive-new')

  await page.getByRole('link', { name: /16 May 2024, number 1062, not played/ }).click()
  await expect(page.getByRole('heading', { name: '#1062' })).toBeVisible()
  await checkScreen(page, info, 'game-start')

  const keyboard = page.getByRole('group', { name: 'Keyboard' })
  await expect(keyboard).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('group', { name: 'Board', exact: true })).toBeInViewport({ ratio: 1 })

  await guess(page, 'stare')
  await guess(page, 'zzzzz', true)
  await expect(page.getByText('Not in the word list')).toBeVisible()
  for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace')
  for (const letter of 'could') {
    await keyboard.getByRole('button', { name: new RegExp(`^${letter}(,|$)`) }).click()
  }
  await keyboard.getByRole('button', { name: 'Enter' }).click()
  await expect(page.getByRole('img', { name: /^Guess 2/ })).toBeVisible()
  await checkScreen(page, info, 'game-middle')

  await page.reload()
  await expect(page.getByRole('img', { name: /^Guess 2/ })).toBeVisible()

  await guess(page, (await answersFrom(page))[1062] ?? '')
  await expect(page.getByRole('heading', { name: 'Solved in 3' })).toBeVisible()
  await checkScreen(page, info, 'game-solved')

  // A click leaves the focus on the page, so typing must not reach the finished board.
  await guess(page, 'crane', true)
  await expect(page.getByRole('heading', { name: 'Solved in 3' })).toBeVisible()

  if (info.project.name === 'phone') await page.getByRole('link', { name: 'Archive' }).click()
  else await page.goBack()
  await expect(page.getByRole('link', { name: /number 1062, solved in 3 guesses/ })).toBeVisible()
  await expect(page).toHaveURL(/m=2024-05/)
})

test('a guess turns over slowly, and the keys follow the last tile', async ({ page }) => {
  await openPuzzle(page, 1062)
  await guess(page, 'stare')
  const ends = await page.getByRole('img', { name: /^Guess 1/ }).evaluate((row) =>
    [...row.children].map((tile) => {
      const { animationDelay, animationDuration } = getComputedStyle(tile)
      return Number.parseFloat(animationDelay) + Number.parseFloat(animationDuration)
    }),
  )
  // The same 1.2 seconds that use-guess-entry.ts waits before it colors the keys.
  expect(ends.map((end) => end.toFixed(1))).toEqual(['0.4', '0.6', '0.8', '1.0', '1.2'])
  await expect(page.getByRole('button', { name: 's, right place' })).toBeVisible()
})

test('the calendar with many games, dark and light', async ({ page }, info) => {
  await page.goto('/')
  const answers = await answersFrom(page)
  await page.evaluate((words) => {
    for (let no = 1500; no < 1900; no++) {
      const lost = no % 11 === 0
      const started = no % 31 === 0
      const row = started ? ['fuzzy'] : lost ? Array(6).fill('fuzzy') : ['fuzzy', words[no]]
      const saved = { g: row.join(','), h: 0, at: started ? null : no }
      if (no % 5 !== 0) localStorage.setItem(`game:past:${no}`, JSON.stringify(saved))
    }
  }, answers)
  await page.goto('/?m=2026-03')
  await expect(page.getByRole('link', { name: /Continue #/ })).toBeVisible()
  await checkScreen(page, info, 'archive-played')

  await page.getByRole('button', { name: 'Not solved' }).click()
  await expect(page).toHaveURL(/show=lost/)
  await checkScreen(page, info, 'archive-filter')
  await page.goto('/stats')
  await expect(page.getByRole('heading', { name: 'Guesses needed' })).toBeVisible()
  await checkScreen(page, info, 'stats')

  await page.goto('/settings')
  await page.getByText('Light', { exact: true }).click()
  await checkScreen(page, info, 'settings-light')
  await page.goto('/?m=2026-03')
  await checkScreen(page, info, 'archive-light')
  await page.goto('/play/past/1674')
  await checkScreen(page, info, 'game-light')
  await page.goto('/stats')
  await expect(page.getByRole('heading', { name: 'Guesses needed' })).toBeVisible()
  await checkScreen(page, info, 'stats-light')
})

test('every display setting at once still fits and reads well', async ({ page }, info) => {
  await page.goto('/settings')
  for (const name of ['High', 'Outline', 'Large']) {
    await page.getByText(name, { exact: true }).click()
  }
  for (const theme of ['Dark', 'Light']) {
    await page.goto('/settings')
    await page.getByText(theme, { exact: true }).click()
    await checkScreen(page, info, `settings-contrast-${theme.toLowerCase()}`)
    await openPuzzle(page, theme === 'Dark' ? 1062 : 1064)
    await guess(page, 'clods')
    await expect(page.getByRole('group', { name: 'Keyboard' })).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('group', { name: 'Board', exact: true })).toBeInViewport({
      ratio: 1,
    })
    await checkScreen(page, info, `game-contrast-${theme.toLowerCase()}`)
  }
})

test('report a problem from a finished game', async ({ page }, info) => {
  await page.goto('/')
  const answers = await answersFrom(page)
  await openPuzzle(page, 241)
  await guess(page, answers[241] ?? '')
  await expect(page.getByText(/AGORA/)).toBeVisible()
  await checkScreen(page, info, 'game-two-answers')
  await page.getByRole('link', { name: 'Report a problem' }).click()
  const box = page.getByRole('textbox', { name: /What is wrong with #241/ })
  await expect(box).toBeFocused()
  await box.fill('Only a test')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('Sent. Thank you')).toBeVisible()
  await checkScreen(page, info, 'about')
})

test('works by keyboard alone', async ({ page }) => {
  await page.goto('/?m=2023-01')
  await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
  await page.keyboard.press('/')
  await page.keyboard.type('yesterday 12')
  await page.keyboard.press('Enter')
  await expect(page.getByText(/^No puzzle matches that/)).toBeVisible()

  await page.getByRole('link', { name: /, 1 January 2023/ }).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page).toHaveURL(/m=2022-12/)
  await expect(page.getByRole('link', { name: /, 31 December 2022/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: '#560' })).toBeVisible()
})

test('addresses that lead nowhere say so', async ({ page }) => {
  await page.goto('/play/past/99999')
  await expect(page.getByRole('heading', { name: 'There is no puzzle here' })).toBeVisible()
  await page.goto('/nowhere')
  await expect(page.getByRole('heading', { name: 'There is no such page' })).toBeVisible()
})
