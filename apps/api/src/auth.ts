import { betterAuth } from 'better-auth'
import type { AppEnv } from './env.ts'
import { fitsHash, hashKey } from './passwords.ts'

const DAY = 86_400

/** The library knows people by address only, so a username is stored as one that cannot exist. */
const NOWHERE = '@name.invalid'
export const addressFor = (username: string) => `${username}${NOWHERE}`
export const usernameOf = (address: string) => address.slice(0, -NOWHERE.length)

/**
 * The sign-in library with this site's choices. Nothing but `accounts.ts` may use it, and its
 * own routes stay closed.
 */
function createAuth(env: AppEnv, origin: string) {
  return betterAuth({
    baseURL: origin,
    secret: env.AUTH_SECRET ?? '',
    database: env.DB,
    telemetry: { enabled: false },
    // A wrong password is no news for the logs.
    logger: { level: 'error' },
    // The limits are in accounts.ts, where they hold across all servers.
    rateLimit: { enabled: false },
    advanced: {
      cookiePrefix: 'games',
      ipAddress: { disableIpTracking: true },
      // The tests run against the real migrations. In use, the check costs 13 queries.
      database: { validateSchema: false },
    },
    session: { expiresIn: 90 * DAY, updateAge: 7 * DAY },
    emailAndPassword: {
      enabled: true,
      // accounts.ts makes accounts itself, in one step that cannot stop halfway.
      disableSignUp: true,
      password: {
        hash: hashKey,
        verify: ({ hash, password }) => fitsHash(password, hash),
      },
    },
    // What is not stored cannot leak.
    databaseHooks: {
      session: {
        create: {
          before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }),
        },
      },
    },
  })
}

type Auth = ReturnType<typeof createAuth>
const ready = new Map<string, Auth>()

/** Kept between requests, because setting it up costs more than using it. */
export function authFor(env: AppEnv, url: string): Auth {
  const { origin } = new URL(url)
  let auth = ready.get(origin)
  if (!auth) {
    auth = createAuth(env, origin)
    ready.set(origin, auth)
  }
  return auth
}
