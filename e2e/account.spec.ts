import { type Browser, expect, type Page, type TestInfo, test } from '@playwright/test'
import { answersFrom, checkScreen, guess, openPuzzle } from './helpers.ts'

/** Every device sits in a network of its own, or the limits on accounts would stop the tests. */
const elsewhere = () => ({ 'cf-connecting-ip': `10.0.0.${Math.random()}` })
test.use({ extraHTTPHeaders: async ({ browserName: _ }, use) => use(elsewhere()) })

const PASSWORD = 'correct horse battery'
const nameFor = (what: string, info: TestInfo) =>
  `${what}_${info.project.name}_${Date.now() % 100_000}`.slice(0, 20)

async function signUp(page: Page, username: string) {
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Password again').fill(PASSWORD)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible()
}

async function signIn(page: Page, username: string, password = PASSWORD) {
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

async function otherDevice(browser: Browser, username: string): Promise<Page> {
  const context = await browser.newContext({ extraHTTPHeaders: elsewhere() })
  const page = await context.newPage()
  await page.goto('/account')
  await signIn(page, username)
  await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible()
  return page
}

const saved = (page: Page) => expect(page.getByText('All your games are saved')).toBeVisible()

test('one account on two devices', async ({ page: phone, browser }, info) => {
  const username = nameFor('two', info)
  await phone.goto('/')
  const answers = await answersFrom(phone)
  const answer = (no: number) => answers[no] ?? ''

  // Played before there was an account, and added only on request.
  await openPuzzle(phone, 1062)
  await guess(phone, answer(1062))
  await phone.goto('/account')
  await checkScreen(phone, info, 'sign-in')
  await phone.getByRole('button', { name: 'Create an account' }).click()
  await checkScreen(phone, info, 'sign-up')
  await phone.getByRole('button', { name: 'Sign in', exact: true }).click()
  await signUp(phone, username)
  await checkScreen(phone, info, 'account-import')

  const laptop = await otherDevice(browser, username)
  await laptop.goto('/archive?m=2024-05')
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
  await laptop.goto('/archive?m=2024-05')
  await expect(laptop.getByRole('link', { name: /number 1063, solved in 2/ })).toBeVisible()
})

test('playing without a network, then signing out', async ({ page, context }, info) => {
  const username = nameFor('off', info)
  await page.goto('/archive')
  await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
  const answers = await answersFrom(page)
  await page.evaluate(async () => {
    const { serviceWorker } = navigator
    if (serviceWorker.controller) return
    await new Promise((done) => serviceWorker.addEventListener('controllerchange', done))
  })
  await page.goto('/account')
  await signUp(page, username)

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
  await expect(page.getByLabel('Username')).toBeVisible()
  await page.goto('/stats')
  await expect(page.getByText(/^Nothing here yet/)).toBeVisible()

  await page.goto('/account')
  await signIn(page, username)
  await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible()
  await page.goto('/play/past/900')
  await expect(page.getByRole('heading', { name: 'Solved in 1' })).toBeVisible()
})

test('downloading and deleting an account', async ({ page }, info) => {
  const username = nameFor('del', info)
  await page.goto('/account')
  await signUp(page, username)
  await page.getByLabel('Name', { exact: true }).fill('Ana')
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
  await expect(page.getByLabel('Username')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Username')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible()
})

test('wrong passwords, a name that is gone, and a new password', async ({
  page: phone,
  browser,
}, info) => {
  const username = nameFor('pw', info)
  await phone.goto('/account')
  await signUp(phone, username)
  const laptop = await otherDevice(browser, username.toUpperCase())

  // Someone else wants the same name, then guesses.
  const context = await browser.newContext({ extraHTTPHeaders: elsewhere() })
  const thief = await context.newPage()
  await thief.goto('/account')
  await thief.getByRole('button', { name: 'Create an account' }).click()
  await thief.getByLabel('Username').fill(username)
  await thief.getByLabel('Password', { exact: true }).fill('another password')
  await thief.getByLabel('Password again').fill('another password')
  await thief.getByRole('button', { name: 'Create account' }).click()
  await expect(thief.getByRole('alert')).toHaveText(
    'This username is taken. If it is yours, sign in',
  )
  await thief.getByRole('button', { name: 'Sign in', exact: true }).click()
  await signIn(thief, username, 'another password')
  await expect(thief.getByRole('alert')).toHaveText('The username or the password is wrong')
  await checkScreen(thief, info, 'sign-in-wrong')

  await phone.getByLabel('Current password').fill(PASSWORD)
  await phone.getByLabel('New password', { exact: true }).fill('a new password')
  await phone.getByLabel('New password again').fill('a new password')
  await phone.getByRole('button', { name: 'Change password' }).click()
  await expect(phone.getByText(/^Password changed/)).toBeVisible()
  await phone.reload()
  await saved(phone)

  await laptop.reload()
  await expect(laptop.getByText(`You were signed out as ${username}`)).toBeVisible()
  await expect(laptop.getByLabel('Username')).toHaveValue(username)
  await signIn(laptop, username)
  await expect(laptop.getByRole('alert')).toHaveText('The username or the password is wrong')
  await signIn(laptop, username, 'a new password')
  await saved(laptop)
})

test('the privacy page', async ({ page }, info) => {
  await page.goto('/archive')
  await page.getByRole('link', { name: 'Privacy' }).click()
  await expect(page.getByRole('heading', { name: 'Privacy', exact: true })).toBeVisible()
  await checkScreen(page, info, 'privacy')
})
