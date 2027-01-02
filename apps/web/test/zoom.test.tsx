import { encodePack } from '@games/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../src/app/routes.tsx'
import { createQueryClient } from '../src/lib/queries.ts'
import { largestZoom } from '../src/ui/zoom.tsx'

describe('the largest zoom', () => {
  it.each([
    ['a laptop', 1280, 650, 100],
    ['a larger laptop', 1536, 730, 100],
    ['a small desktop window', 1280, 800, 100],
    ['a full HD screen', 1920, 950, 110],
    ['the same without the bars of the browser', 1920, 1080, 125],
    ['a 1440p screen', 2560, 1315, 175],
    ['a 4K screen', 3840, 2030, 200],
    ['a tall and narrow window', 1024, 1400, 125],
  ])('on %s (%i by %i) is %i%%', (_, width, height, zoom) => {
    expect(largestZoom(width, height)).toBe(zoom)
  })
})

describe('zooming the puzzle', () => {
  let desktop: boolean
  const resize = (width: number, height: number) =>
    act(() => {
      vi.stubGlobal('innerWidth', width)
      vi.stubGlobal('innerHeight', height)
      window.dispatchEvent(new Event('resize'))
    })
  const size = () => document.documentElement.style.getPropertyValue('--zoom')
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  const open = async () => {
    render(
      <QueryClientProvider client={createQueryClient({ retryDelay: 0 })}>
        <RouterProvider
          router={createMemoryRouter(routes, { initialEntries: ['/words/play/past/5'] })}
        />
      </QueryClientProvider>,
    )
    await screen.findByRole('group', { name: 'Keyboard' })
  }

  beforeEach(async () => {
    desktop = true
    vi.stubGlobal('matchMedia', () => ({ matches: desktop }))
    vi.stubGlobal('fetch', async () => new Response(encodePack(Array(300).fill('zebra'))))
    await resize(2560, 1315)
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('goes up and down in steps, as far as the window has room, and is kept', async () => {
    await open()
    expect(screen.getByRole('group', { name: 'Zoom' }).textContent).toContain('100%')
    expect(screen.getByRole('button', { name: 'Zoom out' })).toHaveProperty('disabled', true)
    for (let i = 0; i < 3; i++) press('Zoom in')
    expect(screen.getByText('150%')).toBeTruthy()
    expect(size()).toBe('1.5')

    cleanup()
    await open()
    expect(screen.getByText('150%')).toBeTruthy()
    press('Zoom in')
    expect(screen.getByRole('button', { name: 'Zoom in' })).toHaveProperty('disabled', true)
    press('Zoom out')
    press('Zoom out')
    expect(size()).toBe('1.25')
  })

  it('gives way when the window gets smaller, and comes back', async () => {
    await open()
    for (let i = 0; i < 3; i++) press('Zoom in')
    await resize(1920, 950)
    expect(screen.getByText('110%')).toBeTruthy()
    expect(size()).toBe('1.1')
    await resize(1280, 800)
    expect(screen.queryByRole('group', { name: 'Zoom' })).toBeNull()
    expect(size()).toBe('1')
    await resize(2560, 1315)
    expect(size()).toBe('1.5')
  })

  it('is not there without a mouse, whatever was chosen before', async () => {
    await open()
    press('Zoom in')
    cleanup()
    desktop = false
    await open()
    expect(screen.queryByRole('group', { name: 'Zoom' })).toBeNull()
    expect(size()).toBe('1')
  })

  it('leaves the focus with the game when it is clicked', async () => {
    await open()
    const allowed = fireEvent.pointerDown(screen.getByRole('button', { name: 'Zoom in' }))
    expect(allowed).toBe(false)
  })
})
