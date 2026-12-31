import { createScheduledController } from 'cloudflare:test'
import { env, exports } from 'cloudflare:workers'
import type { Me } from '@games/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker, { app } from '../src/index.ts'
import { Browser, keyOf, stubServices, visitors } from './browser.ts'

beforeEach(() => stubServices())
afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  await env.DB.batch(['user', 'counts'].map((table) => env.DB.prepare(`DELETE FROM ${table}`)))
})

const count = (table: string) =>
  env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>('n')

describe('signing up', () => {
  it('makes an account and signs in at once', async () => {
    const phone = new Browser()
    const answer = await phone.signUp(' Ana_B ')
    expect(answer.status).toBe(201)
    const { account } = await answer.json<Me>()
    expect(account).toEqual({ id: expect.any(String), username: 'ana_b', name: 'Ana_B' })
    expect((await phone.me()).account).toEqual(account)
  })

  it('sets a cookie that scripts and other sites cannot use', async () => {
    const response = await new Browser().signUp('ana')
    const cookie = response.headers.getSetCookie().find((line) => line.includes('session_token'))
    expect(cookie).toMatch(/^__Secure-/)
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) {
      expect(cookie?.toLowerCase()).toContain(part.toLowerCase())
    }
  })

  it('gives each username out once, in any case, and changes nothing for its owner', async () => {
    const ana = new Browser()
    await ana.signUp('ana', 'the first password')
    const second = new Browser()
    const response = await second.signUp('ANA', 'another password')
    expect([response.status, await second.errorOf(response)]).toEqual([409, 'taken'])
    expect((await second.me()).account).toBeNull()
    expect((await second.signIn('ana', 'another password')).status).toBe(401)
    expect((await new Browser().signIn('ana', 'the first password')).status).toBe(200)
    expect([await count('user'), await count('account')]).toEqual([1, 1])
  })

  it('gives a username to one of two people who ask at the same moment', async () => {
    const people = [new Browser(), new Browser(), new Browser()]
    const statuses = await Promise.all(
      people.map(async (who, i) => (await who.signUp('ana', `password ${i}`)).status),
    )
    expect(statuses.toSorted()).toEqual([201, 409, 409])
    expect([await count('user'), await count('account')]).toEqual([1, 1])
  })

  it('stores neither what the browser sent nor who asked in readable form', async () => {
    await new Browser().signUp('ana', 'a password to look for')
    const tables = await env.DB.batch(
      ['user', 'account', 'session', 'counts'].map((t) => env.DB.prepare(`SELECT * FROM ${t}`)),
    )
    const all = JSON.stringify(tables.map(({ results }) => results))
    expect(all).not.toContain(keyOf('a password to look for'))
    expect(JSON.stringify(tables.at(-1)?.results)).not.toMatch(/ana|10\.0/)
    expect(await env.DB.prepare('SELECT ipAddress, userAgent FROM session').first()).toEqual({
      ipAddress: null,
      userAgent: null,
    })
  })

  it('stores the same password differently for two people', async () => {
    await new Browser().signUp('ana', 'one password')
    await new Browser().signUp('ben', 'one password')
    const { results } = await env.DB.prepare('SELECT DISTINCT password FROM account').all()
    expect(results).toHaveLength(2)
  })

  it.each(['', 'an', 'ana b', 'ana@example.test', 'a'.repeat(21), 'аna'])(
    'refuses the username %j',
    async (username) => {
      const response = await new Browser().signUp(username, 'long enough')
      expect(response.status).toBe(400)
      expect(await count('user')).toBe(0)
    },
  )

  it.each(['', 'short', 'x'.repeat(42), 'x'.repeat(44), `${'x'.repeat(42)}!`, 7, null])(
    'refuses %j, which no page of this site would send as a password',
    async (key) => {
      const response = await new Browser().post('/sign-up', { username: 'ana', key })
      expect(response.status).toBe(400)
      expect(await count('user')).toBe(0)
    },
  )

  it('stops after many accounts from one place, and writes nothing after that', async () => {
    const browser = new Browser()
    expect((await browser.signUp('ana')).status).toBe(201)
    await env.DB.prepare("UPDATE counts SET n = 40 WHERE what LIKE 'new %'").run()
    const before = await count('counts')
    const response = await browser.signUp('ben')
    expect([response.status, await browser.errorOf(response)]).toEqual([429, 'slow_down'])
    expect([await count('counts'), await count('user')]).toEqual([before, 1])
    expect((await new Browser().signUp('ben')).status).toBe(201)
  })

  it('stops at the daily number of new accounts for the whole site', async () => {
    await env.DB.prepare("INSERT INTO counts VALUES ('accounts', ?, 1000)")
      .bind(Math.floor(Date.now() / 86_400_000) * 24)
      .run()
    expect((await new Browser().signUp('ana')).status).toBe(503)
    expect(await count('user')).toBe(0)
  })
})

describe('signing in', () => {
  it('finds the account on another device, in any case', async () => {
    const phone = new Browser()
    await phone.signUp('ana')
    const laptop = new Browser()
    expect((await laptop.signIn(' ANA ', 'ana password')).status).toBe(200)
    expect((await laptop.me()).account).toEqual((await phone.me()).account)
  })

  it('says the same for a wrong password and for a name that nobody has', async () => {
    await new Browser().signUp('ana')
    const answers: unknown[] = []
    for (const name of ['ana', 'nobody']) {
      const browser = new Browser()
      const response = await browser.signIn(name, 'a guess')
      answers.push([response.status, await response.json(), response.headers.getSetCookie()])
      expect((await browser.me()).account).toBeNull()
    }
    expect(answers[0]).toEqual(answers[1])
    expect(answers[0]).toEqual([
      401,
      { error: { code: 'wrong_password', message: 'The username or the password is wrong' } },
      [],
    ])
  })

  it('does not take what is stored in place of the password', async () => {
    await new Browser().signUp('ana')
    const stored = await env.DB.prepare('SELECT password FROM account').first<string>('password')
    for (const part of (stored ?? '').split('$')) {
      const key = part.padEnd(43, '=').slice(0, 43)
      expect((await new Browser().post('/sign-in', { username: 'ana', key })).status).not.toBe(200)
    }
  })

  it('stops after ten tries for one name, but only where they come from', async () => {
    await new Browser().signUp('ana')
    // A computer with ten tries behind it. The faster limit by the minute would come first.
    const thief = new Browser()
    expect((await thief.signIn('ana', 'a guess')).status).toBe(401)
    await env.DB.prepare("UPDATE counts SET n = 10 WHERE what LIKE 'try %'").run()
    const response = await thief.signIn('ana')
    expect([response.status, await thief.errorOf(response)]).toEqual([429, 'slow_down'])
    expect((await thief.me()).account).toBeNull()
    expect((await new Browser().signIn('ana')).status).toBe(200)
  })

  it('stops tries for one name that come from many places', async () => {
    await new Browser().signUp('ana')
    await new Browser().signIn('ana', 'a guess')
    await env.DB.prepare("UPDATE counts SET n = 100 WHERE what LIKE 'name %'").run()
    expect((await new Browser().signIn('ana')).status).toBe(429)
  })

  it('slows down one place that tries many names', async () => {
    const thief = new Browser()
    const statuses: number[] = []
    for (let i = 0; i < 32; i++) statuses.push((await thief.signIn(`name${i}`, 'x')).status)
    expect(statuses.slice(0, 30)).toEqual(Array(30).fill(401))
    expect(statuses.at(-1)).toBe(429)
  })

  it('does not count tries against everyone behind an address once they are refused', async () => {
    await new Browser().signUp('ana')
    const from = { 'cf-connecting-ip': '203.0.113.7' }
    const body = (username: string, password: string) => ({ username, key: keyOf(password) })
    const send = (username: string, password: string) =>
      new Browser().send('POST', '/sign-in', body(username, password), from)
    for (let i = 0; i < 15; i++) await send('nobody', 'a guess')
    const { results } = await env.DB.prepare(
      "SELECT n FROM counts WHERE what LIKE 'from %' OR what LIKE 'try %'",
    ).all()
    expect(results).toEqual([{ n: 10 }, { n: 10 }])
    expect((await send('ana', 'ana password')).status).toBe(200)
  })

  it('counts all addresses of one IPv6 connection as one', async () => {
    await new Browser().signUp('ana')
    const from = (end: string) =>
      new Browser().send(
        'POST',
        '/sign-in',
        { username: 'ana', key: keyOf('a guess') },
        { 'cf-connecting-ip': `2001:db8:1:${end}` },
      )
    // One home often has 256 of these networks.
    await from('100::1')
    await env.DB.prepare("UPDATE counts SET n = 10 WHERE what LIKE 'try %'").run()
    expect((await from('1ff:b:c:d:e')).status).toBe(429)
    expect((await from('200::1')).status).toBe(401)
  })
})

describe('changing the password', () => {
  const change = (browser: Browser, current: string, next: string) =>
    browser.post('/me/password', { current: keyOf(current), next: keyOf(next) })

  it('needs the current one, and signs out every other device', async () => {
    const [phone, laptop] = [new Browser(), new Browser()]
    await phone.signUp('ana', 'the old one')
    await laptop.signIn('ana', 'the old one')
    const wrong = await change(phone, 'a guess', 'the new one')
    expect([wrong.status, await phone.errorOf(wrong)]).toEqual([400, 'wrong_password'])
    expect((await laptop.me()).account).not.toBeNull()

    expect((await change(phone, 'the old one', 'the new one')).status).toBe(200)
    expect((await phone.me()).account?.username).toBe('ana')
    expect((await laptop.me()).account).toBeNull()
    expect((await laptop.signIn('ana', 'the old one')).status).toBe(401)
    expect((await laptop.signIn('ana', 'the new one')).status).toBe(200)
  })

  it('counts wrong tries like a sign-in, so a borrowed phone gives no way to guess', async () => {
    const phone = new Browser()
    await phone.signUp('ana', 'the old one')
    await change(phone, 'a guess', 'the new one')
    await env.DB.prepare("UPDATE counts SET n = 10 WHERE what LIKE 'try %'").run()
    expect((await change(phone, 'the old one', 'the new one')).status).toBe(429)
  })

  it('works while strangers are guessing at the name', async () => {
    const phone = new Browser()
    await phone.signUp('ana', 'the old one')
    await new Browser().signIn('ana', 'a guess')
    await env.DB.prepare("UPDATE counts SET n = 100 WHERE what LIKE 'name %'").run()
    expect((await new Browser().signIn('ana', 'the old one')).status).toBe(429)
    expect((await change(phone, 'the old one', 'the new one')).status).toBe(200)
  })

  it('leaves one session, even if another began while it was changing', async () => {
    const phone = new Browser()
    await phone.signUp('ana', 'the old one')
    // Stands for a sign-in with the old password between the two steps of the library.
    await env.DB.prepare(
      `CREATE TRIGGER thief AFTER UPDATE OF password ON account BEGIN
         INSERT INTO session (id, expiresAt, token, createdAt, updatedAt, userId)
         VALUES ('t', '2099-01-01', 'thief', '2026-01-01', '2026-01-01', NEW.userId);
       END`,
    ).run()
    try {
      expect((await change(phone, 'the old one', 'the new one')).status).toBe(200)
    } finally {
      await env.DB.prepare('DROP TRIGGER thief').run()
    }
    expect(await count('session')).toBe(1)
    expect((await phone.me()).account).not.toBeNull()
  })

  it('is only for someone who is signed in', async () => {
    expect((await change(new Browser(), 'a', 'b')).status).toBe(401)
  })
})

describe('what is closed', () => {
  it.each([
    ['GET', '/auth/get-session'],
    ['POST', '/auth/update-user'],
    ['POST', '/auth/sign-in/email'],
    ['POST', '/auth/sign-up/email'],
    ['POST', '/auth/change-password'],
    ['POST', '/auth/request-password-reset'],
    ['GET', '/auth/callback/google'],
    ['POST', '/sign-in/code'],
    ['POST', '/sign-in/google'],
  ])('%s %s', async (method, path) => {
    expect((await new Browser().send(method, path)).status).toBe(404)
  })

  it.each([
    ['POST', '/sign-up'],
    ['POST', '/sign-in'],
    ['POST', '/me/password'],
    ['POST', '/sign-out'],
    ['PATCH', '/me'],
    ['DELETE', '/me'],
  ])('%s %s from another site', async (method, path) => {
    const browser = new Browser()
    await browser.signUp('ana')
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
      open: false,
      human: null,
    })
    const headers = { origin: 'https://games.test', 'content-type': 'application/json' }
    const body = JSON.stringify({ username: 'ana', key: keyOf('a password') })
    for (const path of ['/sign-up', '/sign-in', '/sign-out']) {
      expect((await call(path, { method: 'POST', headers, body })).status).toBe(404)
    }
    expect(await count('user')).toBe(0)
  })
})

describe('an account', () => {
  it('has a name that can change, without invisible letters', async () => {
    const browser = new Browser()
    await browser.signUp('ana')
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
    await browser.signUp('ana')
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
    await phone.signUp('ana')
    await laptop.signIn('ana')
    await other.signUp('ben')
    await phone.post('/sign-out', { everywhere: true })
    expect((await phone.me()).account).toBeNull()
    expect((await laptop.me()).account).toBeNull()
    expect((await other.me()).account).not.toBeNull()
  })

  it('does not claim to have signed out everywhere when it could not', async () => {
    const [phone, laptop] = [new Browser(), new Browser()]
    await phone.signUp('ana')
    await laptop.signIn('ana')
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
    await browser.signUp('ana')
    for (const [name, value] of browser.cookies) browser.cookies.set(name, `x${value}`)
    expect((await browser.me()).account).toBeNull()
  })

  it('goes with everything that belongs to it, and leaves others alone', async () => {
    const [ana, ben] = [new Browser(), new Browser()]
    await ana.signUp('ana')
    await ben.signUp('ben')
    await ana.sync(0, '1 0 0 crane')
    await ben.sync(0, '1 0 0 crane')
    expect((await ana.send('DELETE', '/me')).status).toBe(200)

    for (const table of ['user', 'session', 'results']) expect(await count(table)).toBe(1)
    const left = await env.DB.batch(
      ['user', 'session', 'account', 'results', 'counts'].map((table) =>
        env.DB.prepare(`SELECT * FROM ${table}`),
      ),
    )
    expect(JSON.stringify(left)).not.toMatch(/\bana\b/)
    expect((await ana.me()).account).toBeNull()
    expect((await ben.me()).account).not.toBeNull()
    // The name is free again, and nothing of the old account comes with it.
    const next = new Browser()
    expect((await next.signUp('ana', 'someone else')).status).toBe(201)
    expect(await (await next.sync(0, '')).json()).toMatchObject({ games: '' })
  })

  it('needs a sign-in from the last day before it is deleted', async () => {
    const browser = new Browser()
    await browser.signUp('ana')
    vi.useFakeTimers({ now: Date.now() + 25 * 3_600_000, toFake: ['Date'] })
    const response = await browser.send('DELETE', '/me')
    expect([response.status, await browser.errorOf(response)]).toEqual([403, 'sign_in_again'])
    expect(await count('user')).toBe(1)
  })

  it('stays signed in for months when it is used', async () => {
    const browser = new Browser()
    await browser.signUp('ana')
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
    await browser.signUp('ana')
    await browser.sync(0, '1 1 1625300000000 crane,mango')
    await new Browser().signUp('ben')
    await browser.post('/friends', { username: 'ben' })
    const response = await browser.get('/me/export')
    expect(response.headers.get('content-disposition')).toContain('attachment')
    expect(await response.json()).toMatchObject({
      account: { username: 'ana' },
      friendsAndRequests: ['ben'],
      declined: [],
      games: [{ pack: 'past', no: 1, status: 'won', guesses: 'crane,mango', hard: 1 }],
    })
    expect((await new Browser().get('/me/export')).status).toBe(401)
  })
})

describe('the check for robots', () => {
  const human = { ...env, TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET: 'secret' }
  const ask = (path: string, body: unknown) =>
    app.fetch(
      new Request(`https://games.test/api${path}`, {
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

  it('guards new accounts once its keys are set, but not signing in', async () => {
    const ana = { username: 'ana', key: keyOf('a password') }
    expect((await ask('/sign-up', ana)).status).toBe(403)
    expect((await ask('/sign-up', { ...ana, human: 'robot' })).status).toBe(403)
    expect(await count('user')).toBe(0)
    expect((await ask('/sign-up', { ...ana, human: 'person' })).status).toBe(201)
    // The whole address, not the part that the limits count.
    expect(visitors.at(-1)).toBe('2001:db8::1')
    expect((await ask('/sign-in', ana)).status).toBe(200)
  })
})

describe('the nightly clean-up', () => {
  it('removes what has expired and keeps the rest', async () => {
    const browser = new Browser()
    await browser.signUp('ana')
    const run = () => worker.scheduled(createScheduledController(), env)
    await run()
    expect(await count('session')).toBe(1)
    expect(await count('counts')).toBeGreaterThan(0)
    vi.useFakeTimers({ now: Date.now() + 3 * 86_400_000, toFake: ['Date'] })
    await run()
    expect(await count('session')).toBe(1)
    expect(await count('counts')).toBe(0)
    vi.useFakeTimers({ now: Date.now() + 91 * 86_400_000, toFake: ['Date'] })
    await run()
    expect([await count('session'), await count('user')]).toEqual([0, 1])
  })
})
