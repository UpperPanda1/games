import type { Context } from 'hono'
import { type App, addressOf } from './http.ts'

/**
 * Asks Cloudflare Turnstile whether a person filled in the form. Without its keys the check is
 * off, and the other limits hold alone.
 */
export async function isHuman(c: Context<App>, token: string | undefined): Promise<boolean> {
  const secret = c.env.TURNSTILE_SECRET
  if (!secret || !c.env.TURNSTILE_SITE_KEY) return true
  if (!token) return false
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret, response: token, remoteip: addressOf(c) }),
  })
  const answer = await response.json<{ success?: boolean }>().catch(() => null)
  return answer?.success === true
}
