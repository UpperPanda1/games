import type { Account } from '@games/core'
import type { Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { AppEnv } from './env.ts'

export type App = {
  Bindings: AppEnv
  /** Only there in routes that stand behind `signedIn`. */
  Variables: { account: Account; signedInAt: number }
}

export function fail(c: Context, status: ContentfulStatusCode, code: string, message: string) {
  c.header('cache-control', 'no-store')
  return c.json({ error: { code, message } }, status)
}

/** Nothing sent here is large. Room for 1,000 letters in any script. */
export const smallBody = bodyLimit({
  maxSize: 8000,
  onError: (c) => fail(c, 413, 'too_large', 'Too much data'),
})

/** The body, or null if it is not JSON. The schemas refuse null. */
export function readJson(c: Context): Promise<unknown> {
  return c.req.json().catch(() => null)
}

/** Browsers send Origin with every write and socket, so another website cannot act for a player. */
export function fromThisSite(c: Context): boolean {
  return c.req.header('origin') === new URL(c.req.url).origin
}

/**
 * Where a request comes from, for the limits. One home with IPv6 often owns all addresses that
 * share the first 56 bits, three groups and a half, so only those count.
 */
export function addressOf(c: Context): string {
  const address = c.req.header('cf-connecting-ip') ?? 'unknown'
  if (!address.includes(':')) return address
  const [front = '', back] = address.split('::')
  const groups = front === '' ? [] : front.split(':')
  // "::" stands for as many zeros as are missing.
  if (back !== undefined) while (groups.length < 4) groups.push('0')
  const [last = '0'] = groups.slice(3, 4)
  return [...groups.slice(0, 3), last.padStart(4, '0').slice(0, 2)].join(':')
}
