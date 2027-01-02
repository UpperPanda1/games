import type { Room } from './room.ts'
import type { Room2048 } from './room-2048.ts'

export interface AppEnv {
  DB: D1Database
  /** The files of the site. */
  ASSETS: Fetcher
  ROOMS: DurableObjectNamespace<Room>
  ROOMS_2048: DurableObjectNamespace<Room2048>
  NEW_ROOMS: RateLimit
  REPORTS: RateLimit
  ADMIN: RateLimit
  SIGN_IN: RateLimit
  SYNC: RateLimit
  FRIENDS: RateLimit
  /** Opens the owner's page. Without it that page does not exist. */
  ADMIN_KEY?: string
  /** Signs the session cookies. Without it there are no accounts, and all else still works. */
  AUTH_SECRET?: string
  /** The check for robots on forms, if both are set. */
  TURNSTILE_SITE_KEY?: string
  TURNSTILE_SECRET?: string
}

declare global {
  namespace Cloudflare {
    interface Env extends AppEnv {}
  }
}
