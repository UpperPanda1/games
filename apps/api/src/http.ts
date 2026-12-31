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

export function addressOf(c: Context): string {
  return c.req.header('cf-connecting-ip') ?? 'unknown'
}
