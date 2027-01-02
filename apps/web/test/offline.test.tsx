import { encodePack } from '@games/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../src/app/routes.tsx'
import { createQueryClient } from '../src/lib/queries.ts'

const PACK = encodePack(['zebra', 'mango', 'tulip'])
let respond: () => Response

beforeEach(() => {
  respond = () => new Response(PACK)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => respond()),
  )
})

const offline = () => {
  throw new TypeError('Failed to fetch')
}

/** Opens the site as a new page load does: nothing in memory, only what the device kept. */
function open(path = '/words/archive') {
  const client = createQueryClient({ retryDelay: 0 })
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)))

describe('without a network', () => {
  it('shows the puzzles from the last visit', async () => {
    const first = open()
    await screen.findByRole('heading', { name: 'Archive' })
    first.unmount()

    respond = offline
    vi.setSystemTime(Date.now() + 3_600_000)
    open()
    expect(screen.getByRole('heading', { name: 'Archive' })).toBeTruthy()
    await settled()
    expect(screen.getByRole('heading', { name: 'Archive' })).toBeTruthy()
  })

  it('says so on a first visit, and can try again', async () => {
    respond = offline
    open()
    expect(await screen.findByRole('heading', { name: 'The puzzles did not load' })).toBeTruthy()
    respond = () => new Response(PACK)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Archive' })).toBeTruthy()
  })

  it('keeps the old puzzles when something else answers, such as a hotel sign-in page', async () => {
    localStorage.setItem('pack:past', `1 ${PACK}`)
    respond = () => new Response('<html>Sign in</html>')
    open()
    await settled()
    expect(screen.getByRole('heading', { name: 'Archive' })).toBeTruthy()
    expect(localStorage.getItem('pack:past')).toBe(`1 ${PACK}`)
  })

  it('keeps the old puzzles when the answer is empty', async () => {
    localStorage.setItem('pack:past', `1 ${PACK}`)
    respond = () => new Response('')
    open()
    await settled()
    expect(screen.getByRole('heading', { name: 'Archive' })).toBeTruthy()
    expect(localStorage.getItem('pack:past')).toBe(`1 ${PACK}`)
  })

  it('asks the server when the copy seems to come from the future', async () => {
    localStorage.setItem('pack:past', `${Date.now() + 86_400_000} ${PACK}`)
    open()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })

  it('ignores a damaged copy', async () => {
    localStorage.setItem('pack:past', 'x')
    open()
    expect(await screen.findByRole('heading', { name: 'Archive' })).toBeTruthy()
  })
})

describe('when the puzzles are switched off', () => {
  it('erases the copy on the device, but keeps the games', async () => {
    localStorage.setItem('pack:past', `1 ${PACK}`)
    localStorage.setItem('game:past:1', '{"g":"mango","h":0,"at":5}')
    const off = { error: { code: 'pack_off', message: 'These puzzles are not available' } }
    respond = () => Response.json(off, { status: 404 })
    open()
    expect(await screen.findByText('These puzzles are not available.')).toBeTruthy()
    expect(localStorage.getItem('pack:past')).toBeNull()
    expect(localStorage.getItem('game:past:1')).not.toBeNull()

    // A lost connection must not bring them back.
    respond = offline
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await settled()
    expect(screen.queryByRole('heading', { name: 'Archive' })).toBeNull()
  })

  it('leaves a way out of a game', async () => {
    const off = { error: { code: 'pack_off', message: 'These puzzles are not available' } }
    respond = () => Response.json(off, { status: 404 })
    open('/words/play/past/1')
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Go to the archive' })).toBeTruthy()
  })
})
