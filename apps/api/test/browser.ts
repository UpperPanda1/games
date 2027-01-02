import { exports } from 'cloudflare:workers'
import type { Me } from '@games/core'
import { vi } from 'vitest'

const SITE = 'https://games.test'

/** Answers for Turnstile. Nothing in a test reaches the network. */
export function stubServices() {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = input instanceof Request ? input.url : String(input)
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

/** What the page makes of a password. Here any 43 letters will do, as long as they differ. */
export function keyOf(password: string): string {
  return btoa(password).replace(/\W/g, '').padEnd(43, 'x').slice(0, 43)
}

/** One browser: it keeps cookies, and has an address of its own for the limits. */
export class Browser {
  cookies = new Map<string, string>()
  get cookie() {
    return [...this.cookies].map((pair) => pair.join('=')).join('; ')
  }
  private readonly address = `10.0.0.${Math.random()}`

  async send(method: string, path: string, body?: unknown, more: Record<string, string> = {}) {
    const headers = new Headers({
      origin: SITE,
      'cf-connecting-ip': this.address,
      cookie: this.cookie,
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
  async sync(since: number, games: string, what = 'past') {
    const player = (await this.me()).account?.id ?? ''
    return this.post(`/sync/${what}`, { player, since, games })
  }

  signUp = (username: string, password = `${username} password`) =>
    this.post('/sign-up', { username, key: keyOf(password) })

  signIn = (username: string, password = `${username} password`) =>
    this.post('/sign-in', { username, key: keyOf(password) })
}
