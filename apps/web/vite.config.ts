import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { precache } from './precache.ts'

export default defineConfig({
  // Small files must stay files: the security policy does not allow fonts inside the styles.
  build: { assetsInlineLimit: 0 },
  plugins: [
    react(),
    precache(),
    cloudflare({
      configPath: '../api/wrangler.jsonc',
      // The same local database that `pnpm db:migrate` and `pnpm db:seed` fill.
      persistState: { path: '../api/.wrangler/state' },
    }),
  ],
})
