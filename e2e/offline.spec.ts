import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, type Page, test } from '@playwright/test'
import { answersFrom, checkScreen, guess } from './helpers.ts'

/** Resolves when every file of the site is on the device. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })

test('the whole archive works without a network', async ({ page, context }, info) => {
  await page.goto('/?m=2024-05')
  await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
  const answers = await answersFrom(page)
  await stored(page)
  await context.setOffline(true)

  await page.reload()
  await page.getByRole('link', { name: /number 1063, not played/ }).click()
  await guess(page, 'stare')
  await page.reload()
  await guess(page, answers[1063] ?? '')
  await expect(page.getByRole('heading', { name: 'Solved in 2' })).toBeVisible()

  // An address that was never opened, and pages with files of their own.
  await page.goto('/play/past/5')
  await expect(page.getByRole('heading', { name: '#5', exact: true })).toBeVisible()
  await page.goto('/stats')
  await expect(page.getByText('Solved in 2', { exact: true })).toBeVisible()
  await page.goto('/rooms')
  await page.getByRole('button', { name: 'Create room' }).click()
  await expect(page.getByRole('alert')).toHaveText('There is no connection')
  await checkScreen(page, info, 'offline-rooms')
})

test('a new version waits until the player reloads', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'The same on every screen size')
  const files = new URL('../apps/web/dist/client/', import.meta.url)
  const types: Record<string, string> = {
    js: 'text/javascript',
    css: 'text/css',
    html: 'text/html',
  }
  let version = 1
  // The same build, but its pages can say which version they are.
  const server = createServer(async (request, response) => {
    const path = request.url === '/' ? 'index.html' : (request.url ?? '').slice(1)
    const type = types[path.split('.').at(-1) ?? '']
    const body = await readFile(new URL(path, files)).catch(() => null)
    if (!body || path.startsWith('api/')) return response.writeHead(503).end()
    response.writeHead(200, type ? { 'content-type': type } : {})
    if (path === 'index.html') return response.end(`${body}<!-- version ${version} -->`)
    if (path === 'sw.js') return response.end(`${body}`.replace(/site-/, `site-${version}-`))
    response.end(body)
  }).listen(0)
  await new Promise((done) => server.once('listening', done))
  const shown = () => page.evaluate(() => document.documentElement.outerHTML)

  try {
    await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/`)
    await stored(page)
    await page.reload()
    await expect(page.getByText('A new version is ready')).toHaveCount(0)

    version = 2
    await page.reload()
    await expect(page.getByText('A new version is ready')).toBeVisible()
    expect(await shown()).toContain('version 1')
    await checkScreen(page, info, 'new-version')
    await page.getByRole('button', { name: 'Reload' }).click()
    await expect.poll(shown).toContain('version 2')
    await expect(page.getByText('A new version is ready')).toHaveCount(0)
  } finally {
    server.close()
  }
})
