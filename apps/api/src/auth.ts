import { LONGEST_NAME } from '@games/core'
import { betterAuth } from 'better-auth'
import { emailOTP } from 'better-auth/plugins/email-otp'
import type { AppEnv } from './env.ts'
import { CODE_MINUTES } from './mail.ts'

const DAY = 86_400

/**
 * The sign-in library with this site's choices. Nothing but `accounts.ts` may use it, and its
 * own routes stay closed, except the one that Google sends people back to.
 */
function createAuth(env: AppEnv, origin: string) {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = env
  return betterAuth({
    baseURL: origin,
    secret: env.AUTH_SECRET ?? '',
    database: env.DB,
    onAPIError: { errorURL: `${origin}/account` },
    telemetry: { enabled: false },
    // The limits are in accounts.ts, where they hold across all servers.
    rateLimit: { enabled: false },
    advanced: { cookiePrefix: 'games', ipAddress: { disableIpTracking: true } },
    session: { expiresIn: 90 * DAY, updateAge: 7 * DAY },
    ...(GOOGLE_CLIENT_ID &&
      GOOGLE_CLIENT_SECRET && {
        socialProviders: {
          google: {
            clientId: GOOGLE_CLIENT_ID,
            clientSecret: GOOGLE_CLIENT_SECRET,
            scope: ['email', 'profile'],
            prompt: 'select_account' as const,
          },
        },
      }),
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: CODE_MINUTES * 60,
        allowedAttempts: 5,
        storeOTP: 'hashed',
        // The library hides a failed message, so accounts.ts asks for a code and sends it.
        async sendVerificationOTP() {
          throw new Error('Codes are sent by accounts.ts')
        },
      }),
    ],
    // What is not stored cannot leak.
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({ data: { ...user, name: cleanName(user.name), image: null } }),
        },
      },
      session: {
        create: {
          before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }),
        },
      },
      account: {
        create: { before: async (account) => ({ data: { ...account, ...NO_TOKENS } }) },
        update: { before: async (account) => ({ data: { ...account, ...NO_TOKENS } }) },
      },
    },
  })
}

/** They would open more at Google than the site needs. The first sign-in has all it uses. */
const NO_TOKENS = { accessToken: null, refreshToken: null, idToken: null }

/** Without invisible characters, and short enough for every screen. */
export function cleanName(name: string): string {
  const visible = name.replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim()
  return [...visible].slice(0, LONGEST_NAME).join('').trim()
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
