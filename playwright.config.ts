import { defineConfig, devices } from '@playwright/test'

const PORT = 4173
const OWNER = 'owner.spec.ts'

/** Runs against the production build in Cloudflare's own runtime, with the real puzzles. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    {
      name: 'phone',
      testIgnore: OWNER,
      use: { ...devices['Pixel 7'], viewport: { width: 360, height: 640 } },
    },
    {
      name: 'desktop',
      testIgnore: OWNER,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    // Switches the puzzles off for everyone, so it runs when all other tests are done.
    {
      name: 'owner',
      testMatch: OWNER,
      dependencies: ['phone', 'desktop'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: [
    {
      command: 'node scripts/mailbox.ts',
      url: 'http://localhost:4199',
      reuseExistingServer: true,
    },
    {
      command: `pnpm local:key && pnpm build && pnpm db:migrate && pnpm db:seed && pnpm --filter @games/web preview --port ${PORT}`,
      url: `http://localhost:${PORT}`,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
})
