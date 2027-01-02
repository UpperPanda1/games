import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, type Page, test } from '@playwright/test'
import { answersFrom, checkScreen, guess } from './helpers.ts'

/** Resolves when every file of the site is on the device. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const { serviceWorker } = navigator
    if (serviceWorker.controller) return
    await new Promise((done) => serviceWorker.addEventListener('controllerchange', done))
  })

test('the whole archive works without a network', async ({ page, context }, info) => {
  await page.goto('/words/archive?m=2024-05')
  await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
  const answers = await answersFrom(page)
  await stored(page)
  await context.setOffline(true)

  // Still the first page of a first visit.
  await page.getByRole('link', { name: /number 1063, not played/ }).click()
  await expect(page.getByRole('group', { name: 'Keyboard' })).toBeVisible()
  await guess(page, 'stare')
  await page.reload()
  await expect(page.getByRole('img', { name: /^Guess 1/ })).toBeVisible()
  await guess(page, answers[1063] ?? '')
  await expect(page.getByRole('heading', { name: 'Solved in 2' })).toBeVisible()

  // An address that was never opened, and pages with files of their own.
  await page.goto('/words/play/past/5')
  await expect(page.getByRole('heading', { name: '#5', exact: true })).toBeVisible()
  await page.goto('/words/stats')
  await expect(page.getByText('Solved in 2', { exact: true })).toBeVisible()
  await page.goto('/words/rooms')
  await page.getByLabel('Your name').fill('Ana')
  await page.getByRole('button', { name: 'Create room' }).click()
  await expect(page.getByRole('alert')).toHaveText('There is no connection')
  await checkScreen(page, info, 'offline-rooms')
})

/**
 * Serves the build as one version after the other, and its pages can say which one they are.
 * `first` changes the service worker of the first version.
 */
async function serveVersions(page: Page, first = (worker: string) => worker) {
  const files = new URL('../apps/web/dist/client/', import.meta.url)
  const types: Record<string, string> = {
    js: 'text/javascript',
    css: 'text/css',
    html: 'text/html',
  }
  let version = 1
  const server = createServer(async (request, response) => {
    const path = request.url === '/' ? 'index.html' : (request.url ?? '').slice(1)
    const type = types[path.split('.').at(-1) ?? '']
    const body = await readFile(new URL(path, files)).catch(() => null)
    if (!body || path.startsWith('api/')) return response.writeHead(503).end()
    response.writeHead(200, type ? { 'content-type': type } : {})
    if (path === 'index.html')
      return response.end(`${body}`.replace('<body', `<body data-version="${version}"`))
    if (path === 'sw.js') {
      // Its version is twelve letters, and the caches are named after it.
      const worker = `${body}`.replace(/"([0-9a-f]{12})"/, `"$1-${version}"`)
      return response.end(version === 1 ? first(worker) : worker)
    }
    response.end(body)
  }).listen(0)
  await new Promise((done) => server.once('listening', done))
  return {
    site: `http://localhost:${(server.address() as AddressInfo).port}`,
    next: () => {
      version++
    },
    shows: (n: string) => expect(page.locator('body')).toHaveAttribute('data-version', n),
    close: () => server.close(),
  }
}

test('a new version waits until the player reloads', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'The same on every screen size')
  const versions = await serveVersions(page)
  try {
    await page.goto(versions.site)
    await stored(page)
    await page.reload()
    await expect(page.getByText('A new version is ready')).toHaveCount(0)

    versions.next()
    await page.goto(`${versions.site}/words/settings`)
    await expect(page.getByText('A new version is ready')).toBeVisible()
    await versions.shows('1')
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
    await checkScreen(page, info, 'new-version')
    await page.getByRole('button', { name: 'Reload' }).click()
    await versions.shows('2')
    await expect(page.getByText('A new version is ready')).toHaveCount(0)
  } finally {
    versions.close()
  }
})

test('a version from before /words makes way for a link to there', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'The same on every screen size')
  // Without the mark it looks like one of those to the next version.
  const versions = await serveVersions(page, (worker) =>
    worker.replaceAll('/knows-games', '/knows-nothing'),
  )
  try {
    await page.goto(versions.site)
    await stored(page)
    versions.next()
    await page.goto(`${versions.site}/words/settings`)
    await versions.shows('2')
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
    await expect(page.getByText('A new version is ready')).toHaveCount(0)
  } finally {
    versions.close()
  }
})
