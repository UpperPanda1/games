import { createScheduledController } from 'cloudflare:test'
import { env, exports } from 'cloudflare:workers'
import type { Me } from '@games/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker, { app } from '../src/index.ts'
import { Browser, mails, stubServices, visitors } from './browser.ts'

beforeEach(() => stubServices())
afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  await env.DB.batch(
    ['user', 'verification', 'counts'].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
  )
})

const count = (table: string) =>
  env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>('n')

describe('signing in with an emailed code', () => {
  it('makes an account the first time and finds it again the next', async () => {
    const phone = new Browser()
    expect((await phone.post('/sign-in/code', { email: ' Ana@Example.test ' })).status).toBe(200)
    expect(mails.at(-1)).toMatchObject({
      to: ['ana@example.test'],
      from: 'Codes <codes@games.test>',
    })
    const answer = await phone.post('/sign-in/email', {
      email: 'ana@example.test',
      code: phone.code(),
    })
    expect(answer.status).toBe(200)
    const { account } = await answer.json<Me>()
    expect(account).toEqual({ id: expect.any(String), name: '', email: 'ana@example.test' })
    expect((await phone.me()).account).toEqual(account)

    const laptop = new Browser()
    await laptop.signIn('ANA@example.test')
    expect((await laptop.me()).account).toEqual(account)
    expect(await count('user')).toBe(1)
  })

  it('sets a cookie that scripts and other sites cannot use', async () => {
    const browser = new Browser()
    const response = await browser.signIn('ana@example.test')
    const cookie = response.headers.getSetCookie().find((line) => line.includes('session_token'))
    expect(cookie).toMatch(/^__Secure-/)
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) {
      expect(cookie?.toLowerCase()).toContain(part.toLowerCase())
    }
  })

  it('refuses a wrong code, and any code after five tries', async () => {
    const browser = new Browser()
    await browser.post('/sign-in/code', { email: 'ana@example.test' })
    const right = browser.code()
    const wrong = right === '111111' ? '222222' : '111111'
    for (let i = 0; i < 5; i++) {
      const response = await browser.post('/sign-in/email', {
        email: 'ana@example.test',
        code: wrong,
      })
      expect([response.status, await browser.errorOf(response)]).toEqual([400, 'wrong_code'])
    }
    const late = await browser.post('/sign-in/email', { email: 'ana@example.test', code: right })
    expect([late.status, await browser.errorOf(late)]).toEqual([400, 'code_used_up'])
    expect((await browser.me()).account).toBeNull()
  })

  it('refuses a code that is too old, or was used before', async () => {
    const browser = new Browser()
    await browser.signIn('ana@example.test')
    const code = browser.code()
    const again = await new Browser().post('/sign-in/email', { email: 'ana@example.test', code })
    expect(again.status).toBe(400)

    await browser.post('/sign-in/code', { email: 'ben@example.test' })
    vi.useFakeTimers({ now: Date.now() + 11 * 60_000, toFake: ['Date'] })
    const old = await browser.post('/sign-in/email', {
      email: 'ben@example.test',
      code: browser.code(),
    })
    expect(await browser.errorOf(old)).toBe('code_used_up')
  })

  it('stores neither the code nor the address in readable form with its limits', async () => {
    const browser = new Browser()
    await browser.post('/sign-in/code', { email: 'ana@example.test' })
    const rows = await env.DB.prepare('SELECT * FROM verification').all()
    expect(JSON.stringify(rows.results)).not.toContain(browser.code())
    const counts = await env.DB.prepare('SELECT * FROM counts').all()
    expect(JSON.stringify(counts.results)).not.toMatch(/ana|10\.0/)
  })

  it('sends three codes an hour to one mailbox, and says so', async () => {
    const browser = new Browser()
    const ask = async (email: string) => (await browser.post('/sign-in/code', { email })).status
    const statuses: number[] = []
    for (let i = 0; i < 4; i++) statuses.push(await ask('ana@example.test'))
    expect(statuses).toEqual([200, 200, 200, 429])
    expect(await ask('ben@example.test')).toBe(200)
  })

  it('does not let a stranger lock someone out', async () => {
    const stranger = new Browser()
    for (let i = 0; i < 9; i++) await stranger.post('/sign-in/code', { email: 'ana@example.test' })
    expect((await new Browser().signIn('ana@example.test')).status).toBe(200)
  })

  it('writes nothing for a request that is over the limit', async () => {
    const stranger = new Browser()
    const ask = (i: number) => stranger.post('/sign-in/code', { email: `p${i}@example.test` })
    for (let i = 0; i < 9; i++) expect((await ask(i)).status).toBe(200)
    await env.DB.prepare("UPDATE counts SET n = 15 WHERE what LIKE 'place %'").run()
    const before = await count('counts')
    expect((await ask(20)).status).toBe(429)
    expect(await count('counts')).toBe(before)
  })

  it('counts all addresses of one IPv6 connection as one', async () => {
    const statuses = new Set<number>()
    for (const end of ['1', 'a:b:c:d', '0:0:0:7', 'ffff:1:2:3']) {
      const from = { 'cf-connecting-ip': end === '1' ? '2001:db8:1::1' : `2001:db8:1:0:${end}` }
      const body = { email: 'ana@example.test' }
      statuses.add((await new Browser().send('POST', '/sign-in/code', body, from)).status)
    }
    expect([...statuses]).toEqual([200, 429])
  })

  it('stops at the daily number of messages for the whole site', async () => {
    await env.DB.prepare("INSERT INTO counts VALUES ('codes', ?, 90)")
      .bind(Math.floor(Date.now() / 86_400_000) * 24)
      .run()
    const response = await new Browser().post('/sign-in/code', { email: 'ana@example.test' })
    expect(response.status).toBe(503)
    expect(mails).toHaveLength(0)
  })

  it.each(['', 'ana', 'ana@', '@example.test', `${'a'.repeat(250)}@example.test`])(
    'refuses the address %j',
    async (email) => {
      expect((await new Browser().post('/sign-in/code', { email })).status).toBe(400)
      expect(mails).toHaveLength(0)
    },
  )

  it('says so when the mail service is down', async () => {
    stubServices({ mailStatus: 500 })
    const response = await new Browser().post('/sign-in/code', { email: 'ana@example.test' })
    expect(response.status).toBe(502)
  })
})

describe('signing in with Google', () => {
  it('leads to Google and back, and keeps no Google token', async () => {
    const browser = new Browser()
    await browser.signInWithGoogle({
      sub: '1',
      email: 'ana@example.test',
      name: 'Ana\u202e  Lovelace the First of Many',
    })
    expect((await browser.me()).account).toMatchObject({
      name: 'Ana Lovelace the Fir',
      email: 'ana@example.test',
    })
    const account = await env.DB.prepare('SELECT * FROM account').first()
    expect(account).toMatchObject({ accessToken: null, refreshToken: null, idToken: null })
    expect(await env.DB.prepare('SELECT image FROM user').first('image')).toBeNull()
    expect(await env.DB.prepare('SELECT ipAddress, userAgent FROM session').first()).toEqual({
      ipAddress: null,
      userAgent: null,
    })
  })

  it('finds the account that an emailed code made', async () => {
    const byMail = new Browser()
    await byMail.signIn('ana@example.test')
    const byGoogle = new Browser()
    await byGoogle.signInWithGoogle({ sub: '1', email: 'ana@example.test', name: 'Ana' })
    expect((await byGoogle.me()).account?.id).toBe((await byMail.me()).account?.id)
  })

  it('does not join an account when Google has not checked the address', async () => {
    await new Browser().signIn('ana@example.test')
    const thief = new Browser()
    const back = await thief.signInWithGoogle({
      sub: '2',
      email: 'ana@example.test',
      name: 'Eve',
      email_verified: false,
    })
    expect(back.headers.get('location')).toMatch(/\/account\?error=/)
    expect((await thief.me()).account).toBeNull()
  })

  it('ignores a way back that this browser did not start', async () => {
    const response = await new Browser().get('/auth/callback/google?code=x&state=y')
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toMatch(/\/account\?error=/)
    expect(await count('user')).toBe(0)
  })
})

describe('what is closed', () => {
  it.each([
    ['GET', '/auth/get-session'],
    ['POST', '/auth/update-user'],
    ['POST', '/auth/sign-in/email-otp'],
    ['POST', '/auth/email-otp/send-verification-otp'],
    ['POST', '/auth/sign-up/email'],
    ['POST', '/auth/callback/google'],
    ['GET', '/auth/callback/github'],
  ])('%s %s', async (method, path) => {
    expect((await new Browser().send(method, path)).status).toBe(404)
  })

  it.each([
    ['POST', '/sign-in/code'],
    ['POST', '/sign-in/email'],
    ['POST', '/sign-in/google'],
    ['POST', '/sign-out'],
    ['PATCH', '/me'],
    ['DELETE', '/me'],
  ])('%s %s from another site', async (method, path) => {
    const browser = new Browser()
    await browser.signIn('ana@example.test')
    const response = await browser.send(method, path, {}, { origin: 'https://evil.test' })
    expect(response.status).toBe(403)
    expect((await browser.me()).account).not.toBeNull()
  })

  it('everything, while the owner has set up no secret', async () => {
    const { AUTH_SECRET: _, ...without } = env
    const call = (path: string, init?: RequestInit) =>
      app.fetch(new Request(`https://games.test/api${path}`, init), without)
    expect(await (await call('/me')).json()).toEqual({
      account: null,
      ways: { google: false, email: false },
      human: null,
    })
    const headers = { origin: 'https://games.test', 'content-type': 'application/json' }
    const body = '{"email":"ana@example.test"}'
    expect((await call('/sign-in/code', { method: 'POST', headers, body })).status).toBe(404)
  })
})

describe('an account', () => {
  it('has a name that can change, without invisible letters', async () => {
    const browser = new Browser()
    await browser.signIn('ana@example.test')
    const response = await browser.send('PATCH', '/me', { name: '  Ana \u200b B ' })
    expect((await response.json<Me>()).account?.name).toBe('Ana B')
    expect((await browser.me()).account?.name).toBe('Ana B')
    const long = await browser.send('PATCH', '/me', { name: '🦊'.repeat(20) })
    expect((await long.json<Me>()).account?.name).toBe('🦊'.repeat(10))
    expect((await browser.send('PATCH', '/me', { name: ' \u200b ' })).status).toBe(400)
    expect((await new Browser().send('PATCH', '/me', { name: 'Eve' })).status).toBe(401)
  })

  it('is closed to a browser after signing out', async () => {
    const browser = new Browser()
    await browser.signIn('ana@example.test')
    const cookies = new Map(browser.cookies)
    await browser.post('/sign-out', {})
    expect((await browser.me()).account).toBeNull()
    // The old cookie is worthless too, not only gone from the browser.
    browser.cookies = cookies
    expect((await browser.me()).account).toBeNull()
    expect(await count('session')).toBe(0)
  })

  it('can be signed out on every device at once', async () => {
    const [phone, laptop, other] = [new Browser(), new Browser(), new Browser()]
    await phone.signIn('ana@example.test')
    await laptop.signIn('ana@example.test')
    await other.signIn('ben@example.test')
    await phone.post('/sign-out', { everywhere: true })
    expect((await phone.me()).account).toBeNull()
    expect((await laptop.me()).account).toBeNull()
    expect((await other.me()).account).not.toBeNull()
  })

  it('does not claim to have signed out everywhere when it could not', async () => {
    const [phone, laptop] = [new Browser(), new Browser()]
    await phone.signIn('ana@example.test')
    await laptop.signIn('ana@example.test')
    phone.cookies.clear()
    expect((await phone.post('/sign-out', { everywhere: true })).status).toBe(401)
    expect((await laptop.me()).account).not.toBeNull()
  })

  it('never travels in the open', async () => {
    const response = await exports.default.fetch(
      new Request('http://games.test/api/me', { redirect: 'manual' }),
    )
    expect([response.status, response.headers.get('location')]).toEqual([
      308,
      'https://games.test/api/me',
    ])
  })

  it('cannot be reached with a changed cookie', async () => {
    const browser = new Browser()
    await browser.signIn('ana@example.test')
    for (const [name, value] of browser.cookies) browser.cookies.set(name, `x${value}`)
    expect((await browser.me()).account).toBeNull()
  })

  it('goes with everything that belongs to it, and leaves others alone', async () => {
    const [ana, ben] = [new Browser(), new Browser()]
    await ana.signIn('ana@example.test')
    await ben.signIn('ben@example.test')
    await ana.sync(0, '1 0 0 crane')
    await ben.sync(0, '1 0 0 crane')
    await new Browser().post('/sign-in/code', { email: 'ana@example.test' })
    expect((await ana.send('DELETE', '/me')).status).toBe(200)

    for (const table of ['user', 'session', 'results']) expect(await count(table)).toBe(1)
    const left = await env.DB.batch(
      ['user', 'session', 'account', 'verification', 'results', 'counts'].map((table) =>
        env.DB.prepare(`SELECT * FROM ${table}`),
      ),
    )
    expect(JSON.stringify(left)).not.toContain('ana@example.test')
    expect((await ana.me()).account).toBeNull()
    expect((await ben.me()).account).not.toBeNull()
  })

  it('needs a sign-in from the last day before it is deleted', async () => {
    const browser = new Browser()
    await browser.signIn('ana@example.test')
    vi.useFakeTimers({ now: Date.now() + 25 * 3_600_000, toFake: ['Date'] })
    const response = await browser.send('DELETE', '/me')
    expect([response.status, await browser.errorOf(response)]).toEqual([403, 'sign_in_again'])
    expect(await count('user')).toBe(1)
  })

  it('stays signed in for months when it is used', async () => {
    const browser = new Browser()
    await browser.signIn('ana@example.test')
    const start = Date.now()
    for (const day of [60, 120, 180]) {
      vi.useFakeTimers({ now: start + day * 86_400_000, toFake: ['Date'] })
      expect((await browser.me()).account).not.toBeNull()
      vi.useRealTimers()
    }
    vi.useFakeTimers({ now: start + 280 * 86_400_000, toFake: ['Date'] })
    expect((await browser.me()).account).toBeNull()
  })

  it('can be downloaded, by its owner only', async () => {
    const browser = new Browser()
    await browser.signIn('ana@example.test')
    await browser.sync(0, '1 1 1625300000000 crane,mango')
    const response = await browser.get('/me/export')
    expect(response.headers.get('content-disposition')).toContain('attachment')
    expect(await response.json()).toMatchObject({
      account: { email: 'ana@example.test' },
      games: [{ pack: 'past', no: 1, status: 'won', guesses: 'crane,mango', hard: 1 }],
    })
    expect((await new Browser().get('/me/export')).status).toBe(401)
  })
})

describe('the check for robots', () => {
  const human = { ...env, TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET: 'secret' }
  const ask = (body: unknown) =>
    app.fetch(
      new Request('https://games.test/api/sign-in/code', {
        method: 'POST',
        headers: {
          origin: 'https://games.test',
          'content-type': 'application/json',
          'cf-connecting-ip': '2001:db8::1',
        },
        body: JSON.stringify(body),
      }),
      human,
    )

  it('is needed before any email goes out', async () => {
    const { MAIL_URL: _, ...live } = env
    const me = async (bindings: typeof live) =>
      (await app.fetch(new Request('https://games.test/api/me'), bindings)).json<Me>()
    expect((await me(live)).ways.email).toBe(false)
    const keys = { TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET: 'secret' }
    expect(await me({ ...live, ...keys })).toMatchObject({ ways: { email: true }, human: 'site' })
  })

  it('guards codes once its keys are set', async () => {
    expect((await ask({ email: 'ana@example.test' })).status).toBe(403)
    expect((await ask({ email: 'ana@example.test', human: 'robot' })).status).toBe(403)
    expect((await ask({ email: 'ana@example.test', human: 'person' })).status).toBe(200)
    // The whole address, not the part that the limits count.
    expect(visitors.at(-1)).toBe('2001:db8::1')
    expect(mails).toHaveLength(1)
  })
})

describe('the nightly clean-up', () => {
  it('removes what has expired and keeps the rest', async () => {
    const browser = new Browser()
    await browser.signIn('ana@example.test')
    await browser.post('/sign-in/code', { email: 'ben@example.test' })
    const run = () => worker.scheduled(createScheduledController(), env)
    await run()
    expect(await count('session')).toBe(1)
    expect(await count('verification')).toBe(1)
    vi.useFakeTimers({ now: Date.now() + 3 * 86_400_000, toFake: ['Date'] })
    await run()
    expect(await count('session')).toBe(1)
    expect(await count('verification')).toBe(0)
    expect(await count('counts')).toBe(0)
  })
})
