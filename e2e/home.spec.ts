import { expect, test } from '@playwright/test'
import { checkScreen } from './helpers.ts'

const SIZES = [
  [320, 480, 96],
  [320, 568, 120],
  [360, 640, 180],
  [375, 553, 140],
  [390, 664, 190],
  [667, 331, 120],
  [844, 390, 160],
  [768, 1024, 320],
  [1280, 800, 320],
  [1920, 950, 320],
] as const

test('the landing page leads to each game and back, by pointer and by key', async ({
  page,
}, info) => {
  const asked: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/')) asked.push(request.url())
  })
  await page.goto('/')
  const heading = page.getByRole('heading', { name: 'Choose a game' })
  await expect(heading).toBeVisible()
  await checkScreen(page, info, 'home')
  expect(asked).toEqual([])

  await page.getByRole('link', { name: '2048' }).click()
  await expect(page).toHaveURL(/\/2048$/)
  await page.getByRole('button', { name: '2048, switch game' }).click()
  await page.getByRole('link', { name: 'All games' }).click()
  await expect(heading).toBeVisible()

  await page.getByRole('link', { name: 'Word archive' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('group', { name: 'Keyboard' })).toBeVisible()
  await expect(page).toHaveURL(/\/words\/play\/past\/\d+$/)
  await page.goBack()
  await expect(heading).toBeVisible()
})

test('both icons fit every window', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own sizes')
  await page.goto('/')
  for (const [width, height, least] of SIZES) {
    await page.setViewportSize({ width, height })
    const icons = await page
      .getByRole('main')
      .getByRole('link')
      .evaluateAll((links) =>
        links.map((link) => {
          const { width, height } = link.firstElementChild?.getBoundingClientRect() ?? new DOMRect()
          return { width: Math.round(width), height: Math.round(height) }
        }),
      )
    const side = icons[0]?.width ?? 0
    expect(icons, `${width}x${height}`).toEqual([0, 1].map(() => ({ width: side, height: side })))
    expect(side, `${width}x${height}`).toBeGreaterThanOrEqual(least)
    const extra = await page.evaluate(() => {
      const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.documentElement
      return [scrollHeight - clientHeight, scrollWidth - clientWidth]
    })
    expect(extra, `scrolling at ${width}x${height}`).toEqual([0, 0])
    await page.screenshot({ path: `test-results/screens/home-${width}x${height}.png` })
  }
})

for (const settings of [
  { theme: 'light' },
  { palette: 'blue' },
  { theme: 'light', palette: 'blue' },
  { contrast: 'high', near: 'outline' },
])
  test(`the icons can be read: ${Object.values(settings).join(', ')}`, async ({ page }, info) => {
    await page.addInitScript(
      (saved) => localStorage.setItem('settings', JSON.stringify(saved)),
      settings,
    )
    await page.goto('/')
    await checkScreen(page, info, `home-${Object.values(settings).join('-')}`)
    const [bar, paper] = await page.evaluate(() => [
      document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
      getComputedStyle(document.body).backgroundColor,
    ])
    expect(bar).toBe(paper)
  })

test('old links go on working, and the way back leaves the site', async ({ page }) => {
  await page.goto('/')
  await page.goto('/play/past/1062')
  await expect(page.getByRole('heading', { name: '#1062' })).toBeVisible()
  await expect(page).toHaveURL(/\/words\/play\/past\/1062$/)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Choose a game' })).toBeVisible()
  await page.goto('/?m=2024-05')
  await expect(page).toHaveURL(/\/words\/archive\?m=2024-05$/)
  await page.goto('/r/ZZZZZZ')
  await expect(page).toHaveURL(/\/words\/r\/ZZZZZZ$/)
})

test('opens without a network after one visit', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const { serviceWorker } = navigator
    if (serviceWorker.controller) return
    await new Promise((done) => serviceWorker.addEventListener('controllerchange', done))
  })
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('link', { name: '2048' }).click()
  await expect(page.getByRole('group', { name: 'Board', exact: true })).toBeVisible()
})
