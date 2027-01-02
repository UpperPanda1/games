import type { Account, Me } from '@games/core'
import { type Context, Hono, type MiddlewareHandler } from 'hono'
import { addressFor, authFor, usernameOf } from './auth.ts'
import { allowed, scramble } from './counts.ts'
import type { AppEnv } from './env.ts'
import { type App, addressOf, fail, fromThisSite, readJson, smallBody } from './http.ts'
import { isHuman } from './human.ts'
import { nameChange, passwordChange, signIn, signUp } from './messages.ts'
import { hashKey } from './passwords.ts'

const SHORTEST_SECRET = 32
/** From one connection, which can be a whole school or a mobile network. */
const NEW_FROM_ONE_PLACE = { hours: 24, limit: 40 }
/** Stands between one script and the 100,000 rows that may be written in a day. */
const NEW_IN_A_DAY = { hours: 24, limit: 1000 }
const TRIES_FROM_ONE_PLACE = { hours: 1, limit: 60 }
/** For one name from one connection. Below the next limit, so one place alone locks no name. */
const TRIES_FROM_ONE_PLACE_FOR_ONE_NAME = { hours: 1, limit: 10 }
const TRIES_FOR_ONE_NAME = { hours: 1, limit: 100 }
const FRESH = 24 * 3_600_000

const auth = (c: Context<App>) => authFor(c.env, c.req.url)

const hasAccounts = ({ AUTH_SECRET = '' }: AppEnv) => AUTH_SECRET.length >= SHORTEST_SECRET

const siteKey = (env: AppEnv) => (env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY) || null

async function readSession(c: Context<App>): Promise<App['Variables'] | null> {
  if (!hasAccounts(c.env) || !c.req.header('cookie')) return null
  const { headers, response } = await auth(c).api.getSession({
    headers: c.req.raw.headers,
    returnHeaders: true,
  })
  // From time to time the session gets a longer life, and the cookie with it.
  passCookies(c, headers)
  if (!response) return null
  const { id, name, email } = response.user
  const account = { id, username: usernameOf(email), name }
  return { account, signedInAt: response.session.createdAt.getTime() }
}

/**
 * Who opens a live connection, or null for a guest. A room must open even when the accounts have
 * a problem. The answer to such a request cannot carry a cookie, so the session stays as it is.
 */
export async function accountOf(c: Context<App>): Promise<Account | null> {
  if (!hasAccounts(c.env) || !c.req.header('cookie')) return null
  try {
    const session = await auth(c).api.getSession({
      headers: c.req.raw.headers,
      query: { disableRefresh: true },
    })
    if (!session) return null
    const { id, name, email } = session.user
    return { id, username: usernameOf(email), name }
  } catch (error) {
    console.error(error)
    return null
  }
}

function passCookies(c: Context, headers: Headers) {
  for (const cookie of headers.getSetCookie()) c.header('set-cookie', cookie, { append: true })
}

/** For routes that belong to one player. */
export const signedIn: MiddlewareHandler<App> = async (c, next) => {
  const session = await readSession(c)
  if (!session) return fail(c, 401, 'signed_out', 'Sign in first')
  c.set('account', session.account)
  c.set('signedInAt', session.signedInAt)
  return next()
}

export const accounts = new Hono<App>()

/** Everything here is about one person, so no cache may keep it. */
accounts.use(async (c, next) => {
  if (c.req.method !== 'GET' && !fromThisSite(c)) {
    return fail(c, 403, 'wrong_origin', 'Not allowed from another site')
  }
  c.header('cache-control', 'no-store')
  return next()
})

const slowDown: MiddlewareHandler<App> = async (c, next) => {
  if (!hasAccounts(c.env)) return fail(c, 404, 'not_found', 'Not found')
  const { success } = await c.env.SIGN_IN.limit({ key: addressOf(c) })
  if (!success) return fail(c, 429, 'slow_down', 'Too many tries. Wait a minute')
  return next()
}

/** Whether one more try at the password of this name is fine from here. Right ones count too. */
async function mayTryHere(c: Context<App>, username: string): Promise<boolean> {
  const { DB } = c.env
  const place = addressOf(c)
  const [here, both] = await Promise.all(
    [place, `${place} ${username}`].map((text) => scramble(c.env, text)),
  )
  // The narrow limit comes first, so that being refused costs nobody else anything.
  return (
    (await allowed(DB, `try ${both}`, TRIES_FROM_ONE_PLACE_FOR_ONE_NAME)) &&
    (await allowed(DB, `from ${here}`, TRIES_FROM_ONE_PLACE))
  )
}

/** The same for tries from anywhere. Only for signing in, or strangers could stop its owner. */
const mayTryAnywhere = async ({ env }: Context<App>, username: string) =>
  allowed(env.DB, `name ${await scramble(env, username)}`, TRIES_FOR_ONE_NAME)

/** Null if the name and the password do not belong together. */
async function startSession(c: Context<App>, username: string, key: string): Promise<Me | null> {
  try {
    const { headers, response } = await auth(c).api.signInEmail({
      body: { email: addressFor(username), password: key },
      returnHeaders: true,
    })
    passCookies(c, headers)
    const { id, name } = response.user
    return meOf(c.env, { id, username, name })
  } catch (error) {
    if (codeOf(error) === 'INVALID_EMAIL_OR_PASSWORD') return null
    throw error
  }
}

accounts.post('/sign-up', smallBody, slowDown, async (c) => {
  const body = signUp.safeParse(await readJson(c))
  if (!body.success) return fail(c, 400, 'bad_request', 'That username or password does not work')
  const { username, key, human } = body.data
  if (!(await isHuman(c, human))) {
    return fail(c, 403, 'not_human', 'The check for robots did not pass. Try again')
  }
  const { DB } = c.env
  const taken = () => fail(c, 409, 'taken', 'This username is taken. If it is yours, sign in')
  const email = addressFor(username.stored)
  // Looking first, so that trying names that are gone does not use up the accounts of a place.
  if (await DB.prepare('SELECT 1 FROM user WHERE email = ?').bind(email).first()) return taken()
  if (!(await allowed(DB, `new ${await scramble(c.env, addressOf(c))}`, NEW_FROM_ONE_PLACE))) {
    return fail(c, 429, 'slow_down', 'Too many new accounts from here. Try again tomorrow')
  }
  if (!(await allowed(DB, 'accounts', NEW_IN_A_DAY))) {
    console.error({ event: 'account_limit_reached' })
    return fail(c, 503, 'full', 'No more accounts can be made today. Try again tomorrow')
  }

  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  // Both or neither, or a name could be gone without a password that opens it.
  const [made] = await DB.batch([
    DB.prepare(
      `INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt)
       VALUES (?1, ?2, ?3, 0, ?4, ?4) ON CONFLICT DO NOTHING`,
    ).bind(id, username.typed, email, now),
    DB.prepare(
      `INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
       SELECT ?1, id, 'credential', id, ?2, ?3, ?3 FROM user WHERE id = ?4`,
    ).bind(crypto.randomUUID(), await hashKey(key), now, id),
  ])
  // Someone else was a moment faster.
  if (made?.meta.changes === 0) return taken()
  const me = await startSession(c, username.stored, key)
  if (!me) throw new Error('A new account does not open')
  return c.json(me, 201)
})

accounts.post('/sign-in', smallBody, slowDown, async (c) => {
  const body = signIn.safeParse(await readJson(c))
  const wrong = () => fail(c, 401, 'wrong_password', 'The username or the password is wrong')
  if (!body.success) return wrong()
  const { username, key } = body.data
  if (!(await mayTryHere(c, username.stored)) || !(await mayTryAnywhere(c, username.stored))) {
    return tooManyTries(c)
  }
  const me = await startSession(c, username.stored, key)
  return me ? c.json(me) : wrong()
})

const tooManyTries = (c: Context) => fail(c, 429, 'slow_down', 'Too many tries. Wait an hour')

accounts.post('/me/password', smallBody, slowDown, signedIn, async (c) => {
  const body = passwordChange.safeParse(await readJson(c))
  if (!body.success) return fail(c, 400, 'bad_request', 'That password does not work')
  const { account } = c.var
  if (!(await mayTryHere(c, account.username))) return tooManyTries(c)
  try {
    const { headers, response } = await auth(c).api.changePassword({
      body: {
        currentPassword: body.data.current,
        newPassword: body.data.next,
        // Whoever knew the old one is out.
        revokeOtherSessions: true,
      },
      headers: c.req.raw.headers,
      returnHeaders: true,
    })
    // The library ends the sessions before it stores the password, so one could begin between.
    await c.env.DB.prepare('DELETE FROM session WHERE userId = ? AND token <> ?')
      .bind(account.id, response.token)
      .run()
    passCookies(c, headers)
    return c.json(meOf(c.env, account))
  } catch (error) {
    if (codeOf(error) !== 'INVALID_PASSWORD') throw error
    return fail(c, 400, 'wrong_password', 'The current password is wrong')
  }
})

accounts.post('/sign-out', smallBody, async (c) => {
  if (!hasAccounts(c.env)) return fail(c, 404, 'not_found', 'Not found')
  const session = await readSession(c)
  const { everywhere } = Object(await readJson(c))
  if (everywhere === true) {
    if (!session) return fail(c, 401, 'signed_out', 'Sign in again to do that')
    await c.env.DB.prepare('DELETE FROM session WHERE userId = ?').bind(session.account.id).run()
  }
  const { headers } = await auth(c).api.signOut({
    headers: c.req.raw.headers,
    returnHeaders: true,
  })
  passCookies(c, headers)
  return c.json({ signedOut: true })
})

accounts.get('/me', async (c) => c.json(meOf(c.env, (await readSession(c))?.account ?? null)))

accounts.patch('/me', smallBody, signedIn, async (c) => {
  const body = nameChange.safeParse(await readJson(c))
  if (!body.success) return fail(c, 400, 'bad_request', 'A name has 1 to 20 letters')
  const { name } = body.data
  const { account } = c.var
  await c.env.DB.prepare('UPDATE user SET name = ?, updatedAt = ? WHERE id = ?')
    .bind(name, new Date().toISOString(), account.id)
    .run()
  return c.json(meOf(c.env, { ...account, name }))
})

accounts.get('/me/export', signedIn, async (c) => {
  const { account } = c.var
  const { results } = await c.env.DB.prepare(
    `SELECT pack, no, status, guesses, hard, imported, finished_at AS finishedAt
     FROM results WHERE user_id = ? ORDER BY pack, no`,
  )
    .bind(account.id)
    .all()
  const { results: games2048 } = await c.env.DB.prepare(
    `SELECT id, CASE state WHEN 0 THEN 'open' WHEN 1 THEN 'left' ELSE 'over' END AS state, score,
       1 << top AS highestTile, n AS moves, imported, played_at AS playedAt, moves AS openMoves
     FROM games_2048 WHERE user_id = ? ORDER BY played_at`,
  )
    .bind(account.id)
    .all()
  const { results: wishes } = await c.env.DB.prepare(
    `SELECT email, state FROM friends JOIN user ON user.id = friend_id WHERE user_id = ?
     ORDER BY email`,
  )
    .bind(account.id)
    .all<{ email: string; state: string }>()
  const own = await c.env.DB.prepare(
    `SELECT show_rooms = 1 AS showRooms, rooms_played AS roomsPlayed, rooms_won AS roomsWon
     FROM players WHERE user_id = ?`,
  )
    .bind(account.id)
    .first()
  const rooms2048 = await c.env.DB.prepare(
    `SELECT rooms_played AS roomsPlayed, rooms_won AS roomsWon FROM players_2048
     WHERE user_id = ?`,
  )
    .bind(account.id)
    .first()
  const { results: open2048 } = await c.env.DB.prepare(
    'SELECT code, config, decided = 1 AS decided FROM open_2048 WHERE user_id = ? AND gone = 0',
  )
    .bind(account.id)
    .all()
  const people = (state: string) =>
    wishes.filter((wish) => wish.state === state).map(({ email }) => usernameOf(email))
  c.header('content-disposition', 'attachment; filename="my-games.json"')
  return c.json({
    account,
    friendsAndRequests: people('yes'),
    declined: people('no'),
    rooms: own,
    games: results,
    games2048,
    rooms2048,
    openRooms2048: open2048,
  })
})

accounts.delete('/me', signedIn, async (c) => {
  const { account, signedInAt } = c.var
  // So that a phone left open on a table is not enough.
  if (Date.now() - signedInAt > FRESH) {
    return fail(c, 403, 'sign_in_again', 'Sign out and in again first, to show that it is you')
  }
  // First, because the list of rooms goes with the account. The name would stay in them for days.
  const { results: open } = await c.env.DB.prepare('SELECT code FROM open_2048 WHERE user_id = ?')
    .bind(account.id)
    .all<{ code: string }>()
  const { ROOMS_2048 } = c.env
  // A room that does not answer keeps the name until it expires. That must not stop the rest.
  await Promise.allSettled(
    open.map(({ code }) => ROOMS_2048.get(ROOMS_2048.idFromName(code)).forget(account.id)),
  )
  // Sessions, the password, games and friends go with it.
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM user WHERE id = ?').bind(account.id),
    c.env.DB.prepare('DELETE FROM counts WHERE what IN (?, ?, ?)').bind(
      `ask ${account.id}`,
      `games ${account.id}`,
      `2048 ${account.id}`,
    ),
  ])
  return c.json({ deleted: true })
})

function meOf(env: AppEnv, account: Account | null): Me {
  return { account, open: hasAccounts(env), human: siteKey(env) }
}

function codeOf(error: unknown): string {
  const body = Object(Object(error).body)
  return typeof body.code === 'string' ? body.code : ''
}
