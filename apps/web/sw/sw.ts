/**
 * Keeps the site on the device, so it opens without a network.
 *
 * Every build has its own cache with all of its files, and a page always gets files of one
 * build. A new build waits until every tab is closed or the player asks for it.
 * The API is never touched here: the app itself keeps the puzzles.
 */
declare const self: ServiceWorkerGlobalScope
/** Filled in by the build, see precache.ts. */
declare const __FILES__: string[]
declare const __VERSION__: string

const PREFIX = 'site-'
const CACHE = PREFIX + __VERSION__

/**
 * In the cache of every build since each game has an address of its own. A build without it takes
 * a link to `/words/…` or `/2048/…` for a mistake, and it is the one that answers at first.
 */
const KNOWS_GAMES = '/knows-games'
const GAMES = /^\/(words|2048)(\/|$)/i

self.addEventListener('install', (event) => {
  event.waitUntil(store().then(relieve))
})

/** Takes over at once from such a build, if somebody has opened an address that it cannot show. */
async function relieve() {
  if ((await stranded()).length > 0) await self.skipWaiting()
}

async function stranded(): Promise<WindowClient[]> {
  const old = (await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== CACHE)
  const known = await Promise.all(
    old.map(async (key) => (await caches.open(key)).match(KNOWS_GAMES)),
  )
  if (old.length === 0 || known.some(Boolean)) return []
  const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  return tabs.filter(({ url }) => GAMES.test(new URL(url).pathname))
}

/** All files of this build or none. The browser tries again later if this fails. */
async function store() {
  const cache = await caches.open(CACHE)
  await cache.addAll(__FILES__.map((path) => new Request(path, { cache: 'no-cache' })))
  await cache.put(KNOWS_GAMES, new Response())
}

self.addEventListener('activate', (event) => {
  const takeOver = async () => {
    const lost = await stranded()
    const old = (await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== CACHE)
    await Promise.all(old.map((key) => caches.delete(key)))
    // Also takes on the page of a first visit, so that it works without a network at once.
    await self.clients.claim()
    // Not waited for, because a page is only answered once this is done.
    for (const tab of lost) tab.navigate(tab.url).catch(() => {})
  }
  event.waitUntil(takeOver())
})

self.addEventListener('message', ({ data }) => {
  if (data === 'update') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return
  // Every page is the same file. The app reads the address and shows the right screen.
  const wanted = request.mode === 'navigate' ? '/' : request
  // Every file has one form, so a Vary header from a server or proxy must not hide it.
  const answer = async () => {
    const cache = await caches.open(CACHE)
    return (await cache.match(wanted, { ignoreVary: true })) ?? fetch(request)
  }
  event.respondWith(answer())
})
