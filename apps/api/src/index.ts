import { encodePack, gameOfCode, newRoomCode, type RoomGame } from '@games/core'
import { type Context, Hono } from 'hono'
import { accountOf, accounts, signedIn } from './accounts.ts'
import { addReport, admin } from './admin.ts'
import { cleanUp } from './counts.ts'
import type { AppEnv } from './env.ts'
import { friends } from './friends.ts'
import { type App, addressOf, fail, fromThisSite, readJson, smallBody } from './http.ts'
import { isHuman } from './human.ts'
import { ACCOUNT_HEADER } from './live-room.ts'
import { report, roomConfig, roomConfig2048 } from './messages.ts'
import { readPack } from './packs.ts'
import { page } from './pages.ts'
import { randomBelow } from './random.ts'
import { sync, syncBody } from './sync.ts'
import { sync2048, syncBody2048 } from './sync-2048.ts'

export { Room } from './room.ts'
export { Room2048 } from './room-2048.ts'

export const app = new Hono<App>().basePath('/api')

app.notFound((c) => fail(c, 404, 'not_found', 'Not found'))
app.onError((error, c) => {
  console.error(error)
  return fail(c, 500, 'server_error', 'Something went wrong')
})

app.route('/admin', admin)

app.get('/packs/:pack', async (c) => {
  const pack = await readPack(c.env.DB, c.req.param('pack'))
  if (!pack) return fail(c, 404, 'pack_off', 'These puzzles are not available')
  const etag = `W/"${pack.version}-${pack.count}"`
  c.header('etag', etag)
  // Short, so that switching a pack off reaches everyone within minutes.
  c.header('cache-control', 'public, max-age=300')
  if (c.req.header('if-none-match') === etag) return c.body(null, 304)
  return c.text(encodePack([pack.answers]))
})

// Before the packs, whose address would take it.
app.post('/sync/2048', syncBody2048, signedIn, sync2048)
app.post('/sync/:pack', syncBody, signedIn, sync)

app.route('/friends', friends)

app.post('/reports', smallBody, async (c) => {
  const body = report.safeParse(await readJson(c))
  if (!body.success) return fail(c, 400, 'bad_request', 'Write a few words, up to 1,000 letters')
  if (!fromThisSite(c)) return fail(c, 403, 'wrong_origin', 'Not allowed from another site')
  if (!(await isHuman(c, body.data.human))) {
    return fail(c, 403, 'not_human', 'The check for robots did not pass. Try again')
  }
  const { success } = await c.env.REPORTS.limit({ key: addressOf(c) })
  if (!success) return fail(c, 429, 'slow_down', 'Too many messages. Try again in a minute')
  if (!(await addReport(c.env.DB, body.data, Date.now()))) {
    return fail(c, 503, 'full', 'Too many messages are waiting. Try again another day')
  }
  return c.json({ sent: true }, 201)
})

/** Finds a free code and makes a room there. */
async function openRoom(
  c: Context<App>,
  game: RoomGame,
  create: (code: string) => Promise<boolean>,
): Promise<Response> {
  // With 887 million codes a second try is rare, and a third means something else is wrong.
  for (let i = 0; i < 3; i++) {
    const code = newRoomCode(randomBelow, game)
    if (await create(code)) return c.json({ code }, 201)
  }
  throw new Error('No free room code')
}

/** Why this address may not make a room now, or null. */
async function roomRefusal(c: Context<App>): Promise<Response | null> {
  if (!fromThisSite(c)) return fail(c, 403, 'wrong_origin', 'Not allowed from another site')
  const { success } = await c.env.NEW_ROOMS.limit({ key: addressOf(c) })
  return success ? null : fail(c, 429, 'slow_down', 'Too many new rooms. Try again in a minute')
}

app.post('/rooms', smallBody, async (c) => {
  const config = roomConfig.safeParse(await readJson(c))
  if (!config.success) return fail(c, 400, 'bad_request', 'These room settings do not work')
  const refusal = await roomRefusal(c)
  if (refusal) return refusal
  // Otherwise the friends would only find out when the game should start.
  if (config.data.words === 'past' && !(await readPack(c.env.DB, 'past'))) {
    return fail(c, 409, 'pack_off', 'Past puzzles are not available. Pick other words')
  }
  const { ROOMS } = c.env
  return openRoom(c, 'words', (code) => ROOMS.get(ROOMS.idFromName(code)).create(config.data, code))
})

app.post('/rooms/2048', smallBody, async (c) => {
  const config = roomConfig2048.safeParse(await readJson(c))
  if (!config.success) return fail(c, 400, 'bad_request', 'These room settings do not work')
  const refusal = await roomRefusal(c)
  if (refusal) return refusal
  const { ROOMS_2048 } = c.env
  return openRoom(c, '2048', (code) =>
    ROOMS_2048.get(ROOMS_2048.idFromName(code)).create(config.data, code),
  )
})

app.get('/rooms/:code/socket', async (c) => {
  const code = c.req.param('code').toUpperCase()
  const game = gameOfCode(code)
  if (!game) return fail(c, 404, 'not_found', 'There is no such room')
  if (!fromThisSite(c)) return fail(c, 403, 'wrong_origin', 'Not allowed from another site')
  if (c.req.header('upgrade') !== 'websocket') {
    return fail(c, 426, 'socket_only', 'This address only takes live connections')
  }
  const headers = new Headers(c.req.raw.headers)
  const account = await accountOf(c)
  headers.set(
    ACCOUNT_HEADER,
    JSON.stringify(account && { id: account.id, username: account.username }),
  )
  const rooms = game === '2048' ? c.env.ROOMS_2048 : c.env.ROOMS
  const room = rooms.get(rooms.idFromName(code))
  return room.fetch(new Request(c.req.raw, { headers }))
})

// Last, because its rules on origins and caches are for its own routes only.
app.route('/', accounts)

export default {
  fetch(request, env, context) {
    const url = new URL(request.url)
    // Session cookies must never travel in the open. A computer talking to itself is fine.
    if (url.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(url.hostname)) {
      url.protocol = 'https:'
      return Response.redirect(url.href, 308)
    }
    const isApi = /^\/api(\/|$)/.test(url.pathname)
    return isApi ? app.fetch(request, env, context) : page(request, env.ASSETS)
  },
  scheduled: (_, env) => cleanUp(env.DB, Date.now()),
} satisfies ExportedHandler<AppEnv>
