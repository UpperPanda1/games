import { type Browser, expect, type Page, test } from '@playwright/test'
import { answersFrom, checkScreen, guess, openPuzzle } from './helpers.ts'

/** Every device sits in a network of its own, or the limits on codes would stop the tests. */
const elsewhere = () => ({ 'cf-connecting-ip': `10.0.0.${Math.random()}` })
test.use({ extraHTTPHeaders: async ({ browserName: _ }, use) => use(elsewhere()) })

/** Signs in on the page that is open, with the code from the mailbox. */
async function enterCode(page: Page, email: string) {
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Email me a code' }).click()
  const box = page.getByLabel('Six-digit code')
  await expect(box).toBeFocused()
  const mail = await (await page.request.get(`http://localhost:4199/?to=${email}`)).text()
  await box.fill(/\d{6}/.exec(mail)?.[0] ?? '')
  await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible()
}

async function otherDevice(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext({ extraHTTPHeaders: elsewhere() })
  const page = await context.newPage()
  await page.goto('/account')
  await enterCode(page, email)
  return page
}

const saved = (page: Page) => expect(page.getByText('All your games are saved')).toBeVisible()

test('one account on two devices', async ({ page: phone, browser }, info) => {
  const email = `two-${info.project.name}-${Date.now()}@example.test`
  await phone.goto('/')
  const answers = await answersFrom(phone)
  const answer = (no: number) => answers[no] ?? ''

  // Played before there was an account, and added only on request.
  await openPuzzle(phone, 1062)
  await guess(phone, answer(1062))
  await phone.goto('/account')
  await checkScreen(phone, info, 'sign-in')
  await phone.getByLabel('Email').fill(email)
  await phone.getByRole('button', { name: 'Email me a code' }).click()
  await expect(phone.getByLabel('Six-digit code')).toBeVisible()
  await checkScreen(phone, info, 'sign-in-code')
  await phone.getByRole('button', { name: 'New code or another address' }).click()
  await enterCode(phone, email)
  await checkScreen(phone, info, 'account-import')

  const laptop = await otherDevice(browser, email)
  await laptop.goto('/?m=2024-05')
  await expect(laptop.getByRole('link', { name: /number 1062, not played/ })).toBeVisible()
  await phone.getByRole('button', { name: 'Add 1 game' }).click()
  await expect(phone.getByText('Added 1 game')).toBeVisible()
  await saved(phone)
  await checkScreen(phone, info, 'account')
  await laptop.reload()
  await expect(laptop.getByRole('link', { name: /number 1062, solved in 1 guess/ })).toBeVisible()

  // A finished game goes over by itself, and a started one when the page is left.
  await openPuzzle(laptop, 1063)
  await guess(laptop, 'stare')
  await laptop.goto('/account')
  await saved(laptop)
  await openPuzzle(phone, 1063)
  await expect(phone.getByRole('img', { name: /^Guess 1/ })).toBeVisible()
  const sent = phone.waitForResponse((response) => response.url().endsWith('/api/sync/past'))
  await guess(phone, answer(1063))
  expect((await sent).status()).toBe(200)
  await laptop.goto('/?m=2024-05')
  await expect(laptop.getByRole('link', { name: /number 1063, solved in 2/ })).toBeVisible()
})

test('playing without a network, then signing out', async ({ page, context }, info) => {
  const email = `off-${info.project.name}-${Date.now()}@example.test`
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
  const answers = await answersFrom(page)
  await page.evaluate(async () => {
    const { serviceWorker } = navigator
    if (serviceWorker.controller) return
    await new Promise((done) => serviceWorker.addEventListener('controllerchange', done))
  })
  await page.goto('/account')
  await enterCode(page, email)

  await context.setOffline(true)
  await page.goto('/play/past/900')
  await expect(page.getByRole('group', { name: 'Keyboard' })).toBeVisible()
  await guess(page, answers[900] ?? '')
  await page.goto('/account')
  await expect(page.getByText('1 game is waiting to be saved')).toBeVisible()
  await checkScreen(page, info, 'account-offline')
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('There is no connection')

  await context.setOffline(false)
  await saved(page)
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByLabel('Email')).toBeVisible()
  await page.goto('/stats')
  await expect(page.getByText(/^Nothing here yet/)).toBeVisible()

  await page.goto('/account')
  await enterCode(page, email)
  await page.goto('/play/past/900')
  await expect(page.getByRole('heading', { name: 'Solved in 1' })).toBeVisible()
})

test('downloading and deleting an account', async ({ page }, info) => {
  const email = `del-${info.project.name}-${Date.now()}@example.test`
  await page.goto('/account')
  await enterCode(page, email)
  await page.getByLabel('Name').fill('Ana')
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByRole('button', { name: 'Save name' })).toBeDisabled()

  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download everything' }).click()
  expect((await download).suggestedFilename()).toBe('my-games.json')

  await page.goto('/rooms')
  await expect(page.getByLabel('Your name')).toHaveValue('Ana')
  await page.goto('/account')
  await page.getByRole('button', { name: 'Delete account' }).click()
  await checkScreen(page, info, 'account-delete')
  await page.getByRole('button', { name: 'Yes, delete everything' }).click()
  await expect(page.getByLabel('Email')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible()
})

test('the privacy page', async ({ page }, info) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Privacy' }).click()
  await expect(page.getByRole('heading', { name: 'Privacy', exact: true })).toBeVisible()
  await checkScreen(page, info, 'privacy')
})
