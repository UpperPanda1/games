import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { projects: ['packages/core', 'data', 'apps/api', 'apps/web'] },
})
