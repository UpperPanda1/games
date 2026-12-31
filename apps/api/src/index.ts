import { encodePack, isRoomCode, newRoomCode } from '@games/core'
import { type Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { AppEnv } from './env.ts'
import { roomConfig } from './messages.ts'
import { readPack } from './packs.ts'
import { randomBelow } from './random.ts'

export { Room } from './room.ts'

type App = { Bindings: AppEnv }

const app = new Hono<App>().basePath('/api')

function fail(c: Context, status: ContentfulStatusCode, code: string, message: string) {
  c.header('cache-control', 'no-store')
  return c.json({ error: { code, message } }, status)
}

app.notFound((c) => fail(c, 404, 'not_found', 'Not found'))
app.onError((error, c) => {
  console.error(error)
  return fail(c, 500, 'server_error', 'Something went wrong')
})

/** Browsers send Origin with every write and socket, so another website cannot act for a player. */
const fromThisSite = (c: Context) => c.req.header('origin') === new URL(c.req.url).origin

app.get('/packs/:pack', async (c) => {
  const pack = await readPack(c.env.DB, c.req.param('pack'), Date.now())
  if (!pack) return fail(c, 404, 'pack_off', 'These puzzles are not available')
  const etag = `W/"${pack.version}-${pack.count}"`
  c.header('etag', etag)
  // Short, so that switching a pack off reaches everyone within minutes.
  c.header('cache-control', 'public, max-age=300')
  if (c.req.header('if-none-match') === etag) return c.body(null, 304)
  return c.text(encodePack([pack.answers]))
})

app.post(
  '/rooms',
  bodyLimit({ maxSize: 1000, onError: (c) => fail(c, 413, 'too_large', 'Too much data') }),
  async (c) => {
    const config = roomConfig.safeParse(await c.req.json().catch(() => null))
    if (!config.success) return fail(c, 400, 'bad_request', 'These room settings do not work')
    if (!fromThisSite(c)) return fail(c, 403, 'wrong_origin', 'Not allowed from another site')
    const address = c.req.header('cf-connecting-ip') ?? 'unknown'
    const { success } = await c.env.NEW_ROOMS.limit({ key: address })
    if (!success) return fail(c, 429, 'slow_down', 'Too many new rooms. Try again in a minute')

    // With 887 million codes a second try is rare, and a third means something else is wrong.
    for (let i = 0; i < 3; i++) {
      const code = newRoomCode(randomBelow)
      const room = c.env.ROOMS.get(c.env.ROOMS.idFromName(code))
      if (await room.create(config.data)) return c.json({ code }, 201)
    }
    throw new Error('No free room code')
  },
)

app.get('/rooms/:code/socket', (c) => {
  const code = c.req.param('code').toUpperCase()
  if (!isRoomCode(code)) return fail(c, 404, 'not_found', 'There is no such room')
  if (!fromThisSite(c)) return fail(c, 403, 'wrong_origin', 'Not allowed from another site')
  if (c.req.header('upgrade') !== 'websocket') {
    return fail(c, 426, 'socket_only', 'This address only takes live connections')
  }
  return c.env.ROOMS.get(c.env.ROOMS.idFromName(code)).fetch(c.req.raw)
})

export default app
