import { expect, test } from '@playwright/test'
import { answersFrom, checkFit, checkScreen, guess, openPuzzle } from './helpers.ts'

test('find a day, solve it and see it in the calendar', async ({ page }, info) => {
  await page.goto('/words/archive?m=2024-05')
  await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
  await checkScreen(page, info, 'archive-new')

  await page.getByRole('link', { name: /16 May 2024, number 1062, not played/ }).click()
  await expect(page.getByRole('heading', { name: '#1062' })).toBeVisible()
  await checkScreen(page, info, 'game-start')
  await checkFit(page)

  const keyboard = page.getByRole('group', { name: 'Keyboard' })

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

// Window sizes of phones with the browser's bars, short laptops and large screens, and how big a
// tile and a key were on them before the board and the keyboard grew.
const WINDOWS = [
  { width: 360, height: 640, tile: 55, key: 52 },
  { width: 375, height: 553, tile: 40, key: 40 },
  { width: 390, height: 664, tile: 59, key: 52 },
  { width: 412, height: 839, tile: 60, key: 52 },
  { width: 768, height: 1024, tile: 60, key: 52 },
  { width: 1280, height: 650, tile: 56, key: 52 },
  { width: 1536, height: 730, tile: 60, key: 52 },
  { width: 1280, height: 800, tile: 60, key: 52 },
  { width: 1920, height: 950, tile: 60, key: 52 },
]

test('board and keyboard use the window, whatever its size', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Sets the sizes itself')
  await openPuzzle(page, 1062)
  await guess(page, 'crane')
  for (const { width, height, ...before } of WINDOWS) {
    await test.step(`${width} by ${height}`, async () => {
      await page.setViewportSize({ width, height })
      const now = await checkFit(page)
      expect(now.tile).toBeGreaterThan(before.tile)
      expect(now.key).toBeGreaterThan(before.key)
      // The first size waits here for the last tile, so that the pictures show the whole word.
      await expect(page.getByRole('button', { name: 'c, not in word' })).toBeVisible()
      await page.screenshot({ path: `test-results/screens/game-${width}x${height}.png` })
    })
  }
})

// How far the game can grow on a desktop, in percent. A laptop has no room to spare.
const ZOOMS = [
  { width: 1280, height: 800, largest: null },
  { width: 1920, height: 950, largest: 110 },
  { width: 2560, height: 1315, largest: 175 },
  { width: 3840, height: 2030, largest: 200 },
]

test('zooming makes the game larger, and nothing else, without scrolling', async ({
  page,
}, info) => {
  await openPuzzle(page, 1062)
  const zoom = page.getByRole('group', { name: 'Zoom' })
  await expect(zoom).toHaveCount(0)
  test.skip(info.project.name !== 'desktop', 'A phone has no such buttons')
  const larger = page.getByRole('button', { name: 'Zoom in' })
  for (const { width, height, largest } of ZOOMS) {
    await test.step(`${width} by ${height}`, async () => {
      await page.setViewportSize({ width, height })
      if (largest === null) return expect(zoom).toHaveCount(0)
      const bar = await page.getByRole('banner').boundingBox()
      await expect(larger).toBeEnabled()
      const place = await larger.boundingBox()
      while (await larger.isEnabled()) {
        await larger.click()
        const { tile } = await checkFit(page)
        expect(tile).toBeCloseTo(0.72 * parseInt((await zoom.textContent()) ?? '', 10), 0)
        // The next click has to find the button where the last one did.
        expect(await larger.boundingBox()).toEqual(place)
      }
      await expect(zoom).toHaveText(`${largest}%`)
      expect(await page.getByRole('banner').boundingBox()).toEqual(bar)
    })
  }
  // Typing still goes to the board, and the choice waits for a window with enough room.
  await guess(page, 'crane')
  await page.setViewportSize({ width: 2560, height: 1315 })
  await checkFit(page)
  await checkScreen(page, info, 'game-zoomed')
  await page.reload()
  await expect(zoom).toHaveText('175%')
})

test('the result fits in the place of the keyboard', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Sets the sizes itself')
  await page.goto('/words')
  const answers = await answersFrom(page)
  // From three finished games on, there is one more link below the result.
  await page.evaluate((words) => {
    for (let no = 1060; no < 1063; no++) {
      localStorage.setItem(`game:past:${no}`, JSON.stringify({ g: words[no], h: 0, at: no }))
    }
  }, answers)
  await page.goto('/words/play/past/1062')
  await expect(page.getByRole('link', { name: 'Sign in to sync your games' })).toBeVisible()
  for (const { width, height } of WINDOWS) {
    await test.step(`${width} by ${height}`, async () => {
      await page.setViewportSize({ width, height })
      const extra = await page.evaluate(
        () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
      )
      expect(extra, 'scrolling down').toBe(0)
    })
  }
})

test('a message lies between board and keyboard and hides no letter', async ({ page }, info) => {
  await openPuzzle(page, 1062)
  for (let i = 0; i < 5; i++) await guess(page, 'crane')
  await guess(page, 'zzzzz', true)
  const message = page.getByText('Not in the word list')
  await expect(message).toBeVisible()
  await checkFit(page)
  await checkScreen(page, info, 'game-message')
  // The top edge of this key lies under the message, and still takes a click.
  await page.keyboard.press('Backspace')
  await expect(message).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page.getByText('Not enough letters')).toBeVisible()
  await page.getByRole('button', { name: 't', exact: true }).click({ position: { x: 10, y: 3 } })
  await expect(page.getByRole('img', { name: 'Typed: Z Z Z Z T' })).toBeVisible()
})

test('previous, random and next lead from puzzle to puzzle', async ({ page }, info) => {
  await openPuzzle(page, 1062)
  await page.getByRole('link', { name: 'Next puzzle, #1063' }).click()
  await expect(page.getByRole('heading', { name: '#1063' })).toBeVisible()
  // Letters and Enter go to the new puzzle, not to the link that was clicked.
  await guess(page, 'stare')
  await expect(page.getByRole('heading', { name: '#1063' })).toBeVisible()
  await page.getByRole('link', { name: 'Previous puzzle, #1062' }).click()
  await expect(page.getByRole('img', { name: 'Empty row' })).toHaveCount(6)
  await page.getByRole('button', { name: 'Random' }).click()
  await expect(page.getByRole('heading', { name: '#1062' })).toHaveCount(0)

  await page.goto('/words/play/past/0')
  await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled()
  await checkScreen(page, info, 'game-first')
})

test('the settings lead back to the puzzle they were opened from', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'A phone has no link to the settings in a game')
  await openPuzzle(page, 1062)
  await guess(page, 'stare')
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByText('Light', { exact: true }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { name: '#1062' })).toBeVisible()
  await expect(page.getByRole('img', { name: /^Guess 1/ })).toBeVisible()

  await page.getByRole('link', { name: 'Settings' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { name: '#1062' })).toBeVisible()

  await page.goto('/words/settings')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('group', { name: 'Keyboard' })).toBeVisible()
})

test('the word game opens on the latest puzzle, with every part one step away', async ({
  page,
}, info) => {
  await page.goto('/words')
  const latest = (await answersFrom(page)).length - 1
  await expect(page.getByRole('heading', { name: `#${latest}` })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled()
  await checkFit(page)
  await checkScreen(page, info, 'latest')
  if (info.project.name === 'phone') {
    await page.getByRole('button', { name: 'Menu' }).click()
    await checkScreen(page, info, 'menu')
    // The board does not take what is typed over it.
    await page.keyboard.type('crane')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('img', { name: 'Empty row' })).toHaveCount(6)
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('link', { name: 'Rooms' }).click()
    await expect(page.getByRole('heading', { name: 'Rooms' })).toBeVisible()
    await page.goBack()
  }
  await page.getByRole('link', { name: 'Archive', exact: true }).first().click()
  await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
  await page.getByRole('link', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('heading', { name: `#${latest}` })).toBeVisible()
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
  await page.goto('/words')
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
  await page.goto('/words/archive?m=2026-03')
  await expect(page.getByRole('link', { name: /Continue #/ })).toBeVisible()
  await checkScreen(page, info, 'archive-played')

  await page.getByRole('button', { name: 'Not solved' }).click()
  await expect(page).toHaveURL(/show=lost/)
  await checkScreen(page, info, 'archive-filter')
  await page.goto('/words/stats')
  for (const name of ['Guesses needed', 'Average over time', 'First words', 'Repeated letters']) {
    await expect(page.getByRole('heading', { name })).toBeVisible()
  }
  await checkScreen(page, info, 'stats')

  await page.goto('/words/settings')
  await page.getByText('Light', { exact: true }).click()
  await checkScreen(page, info, 'settings-light')
  await page.goto('/words/archive?m=2026-03')
  await checkScreen(page, info, 'archive-light')
  await page.goto('/words/play/past/1674')
  await checkScreen(page, info, 'game-light')
  await page.goto('/words/stats')
  await expect(page.getByRole('heading', { name: 'Guesses needed' })).toBeVisible()
  await checkScreen(page, info, 'stats-light')
})

test('every display setting at once still fits and reads well', async ({ page }, info) => {
  await page.goto('/words/settings')
  for (const name of ['High', 'Outline', 'Large']) {
    await page.getByText(name, { exact: true }).click()
  }
  for (const theme of ['Dark', 'Light']) {
    await page.goto('/words/settings')
    await page.getByText(theme, { exact: true }).click()
    await checkScreen(page, info, `settings-contrast-${theme.toLowerCase()}`)
    await openPuzzle(page, theme === 'Dark' ? 1062 : 1064)
    await guess(page, 'clods')
    await checkFit(page)
    await checkScreen(page, info, `game-contrast-${theme.toLowerCase()}`)
  }
})

test('both color schemes read well, dark and light', async ({ page }, info) => {
  await page.goto('/words')
  const answers = await answersFrom(page)
  await page.evaluate((words) => {
    const lost = Array(6).fill('fuzzy').join()
    localStorage.setItem('game:past:1060', JSON.stringify({ g: words[1060], h: 0, at: 1 }))
    localStorage.setItem('game:past:1061', JSON.stringify({ g: lost, h: 0, at: 2 }))
    // Every kind of tile at once: STALL has an L, an A in this place, an S and a T, but no E.
    localStorage.setItem('game:past:1062', JSON.stringify({ g: 'least', h: 0, at: null }))
  }, answers)
  for (const scheme of ['Green and yellow', 'Blue and orange']) {
    for (const theme of ['Dark', 'Light']) {
      const name = `${scheme.split(' ')[0]}-${theme}`.toLowerCase()
      await page.goto('/words/settings')
      await page.getByText(scheme, { exact: true }).click()
      await page.getByText(theme, { exact: true }).click()
      await page.goto('/words/archive?m=2024-05')
      await checkScreen(page, info, `archive-${name}`)
      await page.goto('/words/play/past/1062')
      const row = page.getByRole('img', { name: /^Guess 1/ })
      if (name.startsWith('green')) {
        const colors = await row
          .locator('span')
          .evaluateAll((tiles) => tiles.map((tile) => getComputedStyle(tile).backgroundColor))
        const [near, absent, right] = ['rgb(181, 159, 59)', 'rgb(58, 58, 60)', 'rgb(83, 141, 78)']
        expect(colors).toEqual([near, absent, right, near, near])
      }
      await checkFit(page)
      await checkScreen(page, info, `game-${name}`)
    }
  }
})

test('report a problem from a finished game', async ({ page }, info) => {
  await page.goto('/words')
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
  await page.goto('/words/archive?m=2023-01')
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
  await page.goto('/words/play/past/99999')
  await expect(page.getByRole('heading', { name: 'There is no puzzle here' })).toBeVisible()
  await page.goto('/nowhere')
  await expect(page.getByRole('heading', { name: 'There is no such page' })).toBeVisible()
})
