import { fileURLToPath } from 'node:url'
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineProject } from 'vitest/config'

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url))

export default defineProject({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: path('wrangler.jsonc') },
      miniflare: {
        bindings: {
          MIGRATIONS: await readD1Migrations(path('migrations')),
          ADMIN_KEY: 'a-key-that-only-tests-use',
          AUTH_SECRET: 'a-secret-that-only-the-tests-use-0123456789',
        },
      },
    })),
  ],
  test: { name: 'api', setupFiles: ['test/setup.ts'] },
})
