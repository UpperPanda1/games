import type { Account, Me } from '@games/core'
import { type Context, Hono, type MiddlewareHandler } from 'hono'
import { authFor } from './auth.ts'
import { allowed, scramble } from './counts.ts'
import type { AppEnv } from './env.ts'
import { type App, addressOf, fail, fromThisSite, readJson, smallBody } from './http.ts'
import { isHuman } from './human.ts'
import { sendCode } from './mail.ts'
import { codeRequest, codeSignIn, nameChange } from './messages.ts'

const SHORTEST_SECRET = 32
/** From one connection in a day, which can be a whole school or a mobile network. */
const FROM_ONE_PLACE = { hours: 24, limit: 15 }
/** For one mailbox from one connection. Below the next limit, so no stranger can use it up. */
const FROM_ONE_PLACE_TO_ONE_MAILBOX = { hours: 1, limit: 3 }
const TO_ONE_MAILBOX = { hours: 1, limit: 10 }
const CODES_PER_DAY = 90
const FRESH = 24 * 3_600_000

const auth = (c: Context<App>) => authFor(c.env, c.req.url)

const hasAccounts = ({ AUTH_SECRET = '' }: AppEnv) => AUTH_SECRET.length >= SHORTEST_SECRET

const siteKey = (env: AppEnv) => (env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY) || null

function waysIn(env: AppEnv): Me['ways'] {
  const on = hasAccounts(env)
  return {
    google: on && Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    // Without the check for robots, one script could use up the emails of a day for everyone.
    email: on && Boolean(env.MAIL_KEY && env.MAIL_FROM) && Boolean(siteKey(env) || env.MAIL_URL),
  }
}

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
  return { account: { id, name, email }, signedInAt: response.session.createdAt.getTime() }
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

accounts.use('/sign-in/*', smallBody, async (c, next) => {
  const { success } = await c.env.SIGN_IN.limit({ key: addressOf(c) })
  if (!success) return fail(c, 429, 'slow_down', 'Too many tries. Wait a minute')
  return next()
})

accounts.post('/sign-in/code', async (c) => {
  if (!waysIn(c.env).email) return fail(c, 404, 'not_found', 'Not found')
  const body = codeRequest.safeParse(await readJson(c))
  if (!body.success) return fail(c, 400, 'bad_request', 'That is not an email address')
  const { email, human } = body.data
  if (!(await isHuman(c, human))) {
    return fail(c, 403, 'not_human', 'The check for robots did not pass. Try again')
  }

  const { DB } = c.env
  const place = addressOf(c)
  const [here, both, there] = await Promise.all(
    [place, `${place} ${email}`, email].map((text) => scramble(c.env, text)),
  )
  // The sender's own limits come first, so that being refused costs nobody else anything.
  if (!(await allowed(DB, `place ${here}`, FROM_ONE_PLACE))) {
    return fail(c, 429, 'slow_down', 'Too many codes from here. Try again tomorrow')
  }
  if (
    !(await allowed(DB, `both ${both}`, FROM_ONE_PLACE_TO_ONE_MAILBOX)) ||
    !(await allowed(DB, `mailbox ${there}`, TO_ONE_MAILBOX))
  ) {
    return fail(c, 429, 'slow_down', 'Too many codes for this address. Try again in an hour')
  }
  const perDay = { hours: 24, limit: Number(c.env.MAIL_PER_DAY ?? CODES_PER_DAY) }
  if (!(await allowed(DB, 'codes', perDay))) {
    console.error({ event: 'mail_limit_reached' })
    return fail(c, 503, 'mail_full', 'No more emails can be sent today. Try again tomorrow')
  }
  try {
    const code = await auth(c).api.createVerificationOTP({
      body: { email, type: 'sign-in' },
    })
    await sendCode(c.env, email, code)
  } catch (error) {
    console.error({ event: 'mail_failed', error: String(error) })
    return fail(c, 502, 'mail_failed', 'The email could not be sent. Try again')
  }
  return c.json({ sent: true })
})

accounts.post('/sign-in/email', async (c) => {
  if (!waysIn(c.env).email) return fail(c, 404, 'not_found', 'Not found')
  const body = codeSignIn.safeParse(await readJson(c))
  if (!body.success) return fail(c, 400, 'wrong_code', 'The code has six digits')
  const { email, code } = body.data
  try {
    const { headers, response } = await auth(c).api.signInEmailOTP({
      body: { email, otp: code },
      returnHeaders: true,
    })
    passCookies(c, headers)
    const { id, name } = response.user
    return c.json(meOf(c.env, { id, name, email }))
  } catch (error) {
    const reason = codeOf(error)
    if (reason === 'INVALID_OTP')
      return fail(
        c,
        400,
        'wrong_code',
        'That is not the code. After several tries, ask for a new one',
      )
    if (reason === 'OTP_EXPIRED' || reason === 'TOO_MANY_ATTEMPTS') {
      return fail(c, 400, 'code_used_up', 'This code no longer works. Ask for a new one')
    }
    throw error
  }
})

accounts.post('/sign-in/google', async (c) => {
  if (!waysIn(c.env).google) return fail(c, 404, 'not_found', 'Not found')
  const { headers, response } = await auth(c).api.signInSocial({
    body: { provider: 'google', callbackURL: '/account', errorCallbackURL: '/account' },
    returnHeaders: true,
  })
  passCookies(c, headers)
  return c.json({ url: response.url })
})

/** The only address of the library itself that is open. Google sends people here. */
accounts.get('/auth/callback/google', async (c) => {
  if (!waysIn(c.env).google) return fail(c, 404, 'not_found', 'Not found')
  return auth(c).handler(c.req.raw)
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
  c.header('content-disposition', 'attachment; filename="my-games.json"')
  return c.json({ account, games: results })
})

accounts.delete('/me', signedIn, async (c) => {
  const { account, signedInAt } = c.var
  // So that a phone left open on a table is not enough.
  if (Date.now() - signedInAt > FRESH) {
    return fail(c, 403, 'sign_in_again', 'Sign out and in again first, to show that it is you')
  }
  await c.env.DB.batch([
    // Sessions, sign-in methods and results go with it.
    c.env.DB.prepare('DELETE FROM user WHERE id = ?').bind(account.id),
    c.env.DB.prepare('DELETE FROM verification WHERE identifier = ?').bind(
      `sign-in-otp-${account.email}`,
    ),
  ])
  return c.json({ deleted: true })
})

function meOf(env: AppEnv, account: Account | null): Me {
  return { account, ways: waysIn(env), human: siteKey(env) }
}

function codeOf(error: unknown): string {
  const body = Object(Object(error).body)
  return typeof body.code === 'string' ? body.code : ''
}
