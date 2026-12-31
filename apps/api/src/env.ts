import type { Room } from './room.ts'

export interface AppEnv {
  DB: D1Database
  ROOMS: DurableObjectNamespace<Room>
  NEW_ROOMS: RateLimit
  REPORTS: RateLimit
  ADMIN: RateLimit
  /** Opens the owner's page. Without it that page does not exist. */
  ADMIN_KEY?: string
}

declare global {
  namespace Cloudflare {
    interface Env extends AppEnv {}
  }
}
