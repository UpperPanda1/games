import type { AppEnv } from './env.ts'
import { forgottenSince } from './room-presence.ts'

/**
 * Counts one more of something, unless the limit for this stretch of time is reached. Exact and
 * the same everywhere, unlike the rate limit bindings, so it guards what costs money. A refusal
 * writes nothing. `more` counts several at once, and may go over the limit with the last lot.
 */
export async function allowed(
  db: D1Database,
  what: string,
  { hours, limit }: { hours: number; limit: number },
  more = 1,
): Promise<boolean> {
  const period = Math.floor(Date.now() / (hours * 3_600_000)) * hours
  const n = await db
    .prepare(
      `INSERT INTO counts (what, period, n) VALUES (?1, ?2, ?4)
       ON CONFLICT DO UPDATE SET n = n + ?4 WHERE n < ?3 RETURNING n`,
    )
    .bind(what, period, limit, more)
    .first<number>('n')
  return n !== null
}

/** Stands for a username or network address in `counts`, so that neither is stored there. */
export async function scramble(env: AppEnv, text: string): Promise<string> {
  const bytes = (part: string) => new TextEncoder().encode(part)
  const algorithm = { name: 'HMAC', hash: 'SHA-256' }
  const secret = bytes(env.AUTH_SECRET ?? '')
  const key = await crypto.subtle.importKey('raw', secret, algorithm, false, ['sign'])
  const hash = await crypto.subtle.sign('HMAC', key, bytes(text))
  return btoa(String.fromCharCode(...new Uint8Array(hash).slice(0, 18)))
}

/** Runs once a day: what has expired helps nobody and says something about people. */
export async function cleanUp(db: D1Database, now: number): Promise<void> {
  const date = new Date(now).toISOString()
  await db.batch([
    db.prepare('DELETE FROM session WHERE expiresAt < ?').bind(date),
    db.prepare('DELETE FROM rooms WHERE changed_at < ?').bind(forgottenSince(now)),
    db.prepare('DELETE FROM open_2048 WHERE until < ?').bind(now),
    db.prepare('DELETE FROM counts WHERE period < ?').bind(now / 3_600_000 - 48),
  ])
}
