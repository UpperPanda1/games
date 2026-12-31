import type { Room } from './room.ts'

export interface AppEnv {
  DB: D1Database
  /** The files of the site. */
  ASSETS: Fetcher
  ROOMS: DurableObjectNamespace<Room>
  NEW_ROOMS: RateLimit
  REPORTS: RateLimit
  ADMIN: RateLimit
  SIGN_IN: RateLimit
  SYNC: RateLimit
  /** Opens the owner's page. Without it that page does not exist. */
  ADMIN_KEY?: string
  /** Signs the session cookies. Without it there are no accounts, and all else still works. */
  AUTH_SECRET?: string
  /** Sign-in with Google, if both are set. */
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  /** Sign-in with an emailed code, if both are set. */
  MAIL_KEY?: string
  MAIL_FROM?: string
  /** Another address that takes mail in the same form. For local work and tests. */
  MAIL_URL?: string
  /** How many codes may go out in a day. The free plan of Resend sends 100 messages. */
  MAIL_PER_DAY?: string
  /** The check for robots on forms, if both are set. */
  TURNSTILE_SITE_KEY?: string
  TURNSTILE_SECRET?: string
}

declare global {
  namespace Cloudflare {
    interface Env extends AppEnv {}
  }
}
