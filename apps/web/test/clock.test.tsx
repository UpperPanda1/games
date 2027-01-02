import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Clock } from '../src/room/clock.tsx'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
})
afterEach(() => void vi.useRealTimers())

it('shows every second when it begins, and wakes the page no more often', () => {
  const asked = vi.spyOn(window, 'setTimeout')
  // 300 ms ahead of the clock of the server, in the middle of a second.
  const { container } = render(<Clock until={1_005_000} offset={300} />)
  const seen: string[] = []
  for (let i = 0; i <= 60; i++) {
    const text = container.textContent ?? ''
    if (seen.at(-1) !== text) seen.push(text)
    const left = Math.max(0, 1_005_000 - Date.now() - 300)
    expect(text).toBe(`0:0${Math.ceil(left / 1000)}`)
    act(() => void vi.advanceTimersByTime(100))
  }
  expect(seen).toEqual(['0:05', '0:04', '0:03', '0:02', '0:01', '0:00'])
  expect(asked.mock.calls.length).toBeLessThanOrEqual(6)
  // Nothing goes on after the end.
  expect(vi.getTimerCount()).toBe(0)
})
