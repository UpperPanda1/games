import { defineConfig, devices } from '@playwright/test'

const PORT = 4173
const OWNER = 'owner.spec.ts'
const SPEED = 'speed.spec.ts'

/**
 * The engines of Safari and Firefox. Apart, because few computers have them, and with more time,
 * because both are slower here than Chromium.
 */
const OTHERS = [
  {
    name: 'safari',
    testIgnore: [OWNER, SPEED],
    timeout: 60_000,
    use: { ...devices['iPhone 15'], viewport: { width: 360, height: 640 } },
  },
  {
    name: 'firefox',
    testIgnore: [OWNER, SPEED],
    timeout: 60_000,
    use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } },
  },
]

/** Runs against the production build in Cloudflare's own runtime, with the real puzzles. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: process.env.OTHER_BROWSERS
    ? OTHERS
    : [
        {
          name: 'phone',
          testIgnore: [OWNER, SPEED],
          use: { ...devices['Pixel 7'], viewport: { width: 360, height: 640 } },
        },
        {
          name: 'desktop',
          testIgnore: [OWNER, SPEED],
          use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
        },
        // Alone on the machine, or the other tests would be measured too.
        {
          name: 'speed',
          testMatch: SPEED,
          dependencies: ['phone', 'desktop'],
          workers: 1,
          use: { ...devices['Pixel 7'], viewport: { width: 360, height: 640 } },
        },
        // Switches the puzzles off for everyone, so it runs when all other tests are done.
        {
          name: 'owner',
          testMatch: OWNER,
          dependencies: ['phone', 'desktop', 'speed'],
          use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
        },
      ],
  webServer: [
    {
      command: `pnpm local:key && pnpm build && pnpm db:migrate && pnpm db:seed && pnpm --filter @games/web preview --port ${PORT}`,
      url: `http://localhost:${PORT}`,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
})
