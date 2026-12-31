import { cleanup, configure } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

// The result of a game comes after a reveal of 1.2 seconds, longer than the library waits.
configure({ asyncUtilTimeout: 3000 })

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})
