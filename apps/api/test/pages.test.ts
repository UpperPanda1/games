import { describe, expect, it, vi } from 'vitest'
import { page } from '../src/pages.ts'

const assets = {
  fetch: vi.fn(async (request: Request) => new Response(new URL(request.url).pathname)),
} as unknown as Fetcher

describe('addresses that are not files', () => {
  it.each(['/play/past/3', '/r/K7MPQ2', '/nowhere'])('%s gets the app', async (path) => {
    const response = await page(new Request(`https://games.test${path}?a=b`), assets)
    expect(await response.text()).toBe('/')
  })

  it.each(['/assets/index-old.js', '/sw-old.js', '/favicon.ico'])('%s is missing', async (path) => {
    expect((await page(new Request(`https://games.test${path}`), assets)).status).toBe(404)
  })
})
