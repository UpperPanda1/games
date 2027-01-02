import react from '@vitejs/plugin-react'
import { defineProject } from 'vitest/config'

export default defineProject({
  plugins: [react()],
  test: {
    name: 'web',
    environment: 'happy-dom',
    setupFiles: ['test/setup.ts'],
    // Styles are empty in tests, except for the tokens, whose colors are checked.
    css: { include: [/theme\.css/], modules: { classNameStrategy: 'non-scoped' } },
  },
})
