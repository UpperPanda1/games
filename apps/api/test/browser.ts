import { env, exports } from 'cloudflare:workers'
import type { Me } from '@games/core'
import { vi } from 'vitest'

const SITE = 'https://games.test'

interface GooglePerson {
  sub: string
  email: string
  name: string
  email_verified?: boolean
}

export const mails: { to: string[]; from: string; subject: string; text: string }[] = []
let person: GooglePerson

/** Answers for the mail service, Google and Turnstile. Nothing in a test reaches the network. */
export function stubServices({ mailStatus = 200 } = {}) {
  mails.length = 0
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url === env.MAIL_URL) {
      if (mailStatus === 200) mails.push(JSON.parse(String(init.body)))
      return Response.json({}, { status: mailStatus })
    }
    if (url === 'https://oauth2.googleapis.com/token') {
      const part = (value: unknown) =>
        btoa(unescape(encodeURIComponent(JSON.stringify(value))))
          .replace(/=+$/, '')
          .replaceAll('+', '-')
          .replaceAll('/', '_')
      const token = [{ alg: 'none' }, { email_verified: true, ...person }, ''].map(part).join('.')
      return Response.json({ access_token: 'secret-token', id_token: token, expires_in: 60 })
    }
    if (url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
      const { response, remoteip } = JSON.parse(String(init.body))
      visitors.push(remoteip)
      return Response.json({ success: response === 'person' })
    }
    throw new Error(`A test asked for ${url}`)
  })
}

/** The addresses that the check for robots was told. */
export const visitors: unknown[] = []

/** One browser: it keeps cookies, and has an address of its own for the limits. */
export class Browser {
  cookies = new Map<string, string>()
  private readonly address = `10.0.0.${Math.random()}`

  async send(method: string, path: string, body?: unknown, more: Record<string, string> = {}) {
    const headers = new Headers({
      origin: SITE,
      'cf-connecting-ip': this.address,
      cookie: [...this.cookies].map((pair) => pair.join('=')).join('; '),
      ...more,
    })
    const init: RequestInit = { method, headers, redirect: 'manual' }
    if (body !== undefined) {
      headers.set('content-type', 'application/json')
      init.body = JSON.stringify(body)
    }
    const response = await exports.default.fetch(new Request(`${SITE}/api${path}`, init))
    for (const line of response.headers.getSetCookie()) {
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(line) ?? []
      if (value === '' || /max-age=0(;|$)/i.test(line)) this.cookies.delete(name)
      else this.cookies.set(name, value)
    }
    return response
  }

  get = (path: string) => this.send('GET', path)
  post = (path: string, body: unknown) => this.send('POST', path, body)
  me = async () => (await this.get('/me')).json<Me>()
  errorOf = async (response: Response) =>
    (await response.json<{ error: { code: string } }>()).error.code

  /** Sends and asks for games as the page does. */
  async sync(since: number, games: string) {
    const player = (await this.me()).account?.id ?? ''
    return this.post('/sync/past', { player, since, games })
  }

  /** The code in the last message that went out. */
  code = () => /\d{6}/.exec(mails.at(-1)?.text ?? '')?.[0] ?? ''

  async signIn(email: string) {
    await this.post('/sign-in/code', { email })
    return this.post('/sign-in/email', { email, code: this.code() })
  }

  /** Does what a browser does when a person says yes at Google. */
  async signInWithGoogle(who: GooglePerson) {
    person = who
    const { url } = await (await this.post('/sign-in/google', {})).json<{ url: string }>()
    const state = new URL(url).searchParams.get('state')
    return this.get(`/auth/callback/google?code=abc&state=${state}`)
  }
}
