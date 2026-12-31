import type { Room } from './room.ts'

export interface AppEnv {
  DB: D1Database
  ROOMS: DurableObjectNamespace<Room>
  NEW_ROOMS: RateLimit
}

declare global {
  namespace Cloudflare {
    interface Env extends AppEnv {}
  }
}
