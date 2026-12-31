import type { Me } from '@games/core'
import { encodePack } from '@games/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../src/app/routes.tsx'
import { currentAccount, setAccount } from '../src/lib/account.ts'
import { currentGames, saveGame } from '../src/lib/games.ts'
import { createQueryClient } from '../src/lib/queries.ts'

const ANA = { id: 'ana', name: 'Ana', email: 'ana@example.test' }
const NOBODY: Me = { account: null, ways: { google: true, email: true }, human: null }
const PACK = encodePack(Array(300).fill('zebra'))

let calls: { path: string; method: string; body: Record<string, unknown> }[]
/** Overrides for single routes, as "METHOD /path". */
let answers: Record<string, () => Response>
let me: Me
/** Holds back the next answer about who is signed in. */
let slow: Promise<void> | null

beforeEach(() => {
  sessionStorage.clear()
  setAccount(null)
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
  calls = []
  answers = {}
  me = NOBODY
  slow = null
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      const body = init.body ? JSON.parse(String(init.body)) : {}
      if (path === '/api/packs/past') return new Response(PACK)
      calls.push({ path, method, body })
      const own = answers[`${method} ${path}`]
      if (own) return own()
      if (slow && path === '/api/me') {
        const [now, wait] = [me, slow]
        slow = null
        await wait
        init.signal?.throwIfAborted()
        return Response.json(now)
      }
      if (path === '/api/sync/past') return Response.json({ rev: 1, games: body.games })
      if (path === '/api/sign-in/email') me = { ...me, account: ANA }
      if (path === '/api/sign-out' || (path === '/api/me' && method === 'DELETE')) {
        me = { ...me, account: null }
      }
      return Response.json(me)
    }),
  )
})

const refusal = (status: number, code: string, message: string) => () =>
  Response.json({ error: { code, message } }, { status })
const called = (path: string) => calls.filter((call) => call.path === path)

function open(path = '/account') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const client = createQueryClient({ retryDelay: 0 })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return client
}

async function askForCode() {
  fireEvent.change(await screen.findByLabelText('Email'), {
    target: { value: 'ana@example.test' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
  return screen.findByLabelText('Six-digit code')
}

describe('signing in', () => {
  it('sends a code, and signs in as soon as all six digits are there', async () => {
    open()
    const box = await askForCode()
    expect(screen.getByText(/ana@example\.test/)).toBeTruthy()
    fireEvent.change(box, { target: { value: '123 45' } })
    expect(called('/api/sign-in/email')).toHaveLength(0)
    fireEvent.change(box, { target: { value: '123 456' } })
    expect(await screen.findByRole('heading', { name: 'Account' })).toBeTruthy()
    expect(called('/api/sign-in/email')[0]?.body).toEqual({
      email: 'ana@example.test',
      code: '123456',
    })
    expect(currentAccount()).toEqual(ANA)
  })

  it('says when the code is wrong, and lets the player try again', async () => {
    answers['POST /api/sign-in/email'] = refusal(400, 'wrong_code', 'That is not the code')
    open()
    const box = await askForCode()
    fireEvent.change(box, { target: { value: '111111' } })
    expect((await screen.findByRole('alert')).textContent).toBe('That is not the code')
    expect(box).toHaveProperty('value', '')
    delete answers['POST /api/sign-in/email']
    fireEvent.change(box, { target: { value: '222222' } })
    expect(await screen.findByRole('heading', { name: 'Account' })).toBeTruthy()
  })

  it('can go back to another address', async () => {
    open()
    await askForCode()
    fireEvent.click(screen.getByRole('button', { name: 'New code or another address' }))
    expect(screen.getByLabelText('Email')).toHaveProperty('value', 'ana@example.test')
  })

  it('still asks for the code after a reload', async () => {
    open()
    await askForCode()
    cleanup()
    open()
    expect(await screen.findByLabelText('Six-digit code')).toBeTruthy()
    expect(called('/api/sign-in/code')).toHaveLength(1)
  })

  it('says what stops the check for robots, and can try again', async () => {
    me = { ...NOBODY, human: 'site-key' }
    open()
    await screen.findByLabelText('Email')
    expect(screen.getByRole('button', { name: 'Email me a code' })).toHaveProperty('disabled', true)
    expect(await screen.findByText(/^The check for robots did not load/)).toBeTruthy()

    let pass = (_: string) => {}
    window.turnstile = {
      render: (_: unknown, options: { callback(token: string): void }) => {
        pass = options.callback
        return 'id'
      },
      remove: () => {},
    }
    // The test browser loads no scripts, so this one says that it did.
    vi.spyOn(document.head, 'append').mockImplementation((script) => {
      queueMicrotask(() => (script as HTMLScriptElement).onload?.(new Event('load')))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    act(() => pass('a-token'))
    await askForCode()
    expect(called('/api/sign-in/code')[0]?.body).toEqual({
      email: 'ana@example.test',
      human: 'a-token',
    })
    delete window.turnstile
  })

  it('shows only the ways that are set up', async () => {
    me = { ...NOBODY, ways: { google: false, email: true } }
    open()
    await screen.findByLabelText('Email')
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull()
  })

  it('says so when there are none', async () => {
    me = { ...NOBODY, ways: { google: false, email: false } }
    open()
    expect(await screen.findByText(/^Accounts are not open yet/)).toBeTruthy()
  })

  it('explains a failed return from Google', async () => {
    open('/account?error=account_not_linked')
    expect((await screen.findByRole('alert')).textContent).toMatch(/Google did not work/)
  })

  it('recognizes someone who comes back from Google', async () => {
    me = { ...NOBODY, account: ANA }
    open()
    expect(await screen.findByRole('heading', { name: 'Account' })).toBeTruthy()
    expect(currentAccount()).toEqual(ANA)
  })

  it('works out what is wrong when there is no connection', async () => {
    answers['GET /api/me'] = () => {
      throw new TypeError('offline')
    }
    open()
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})

describe('the account page', () => {
  beforeEach(() => {
    me = { ...NOBODY, account: ANA }
  })

  it('offers games from before, and adds them only when asked', async () => {
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: 5 })
    saveGame(2, { guesses: ['crane'], hard: false, finishedAt: null })
    setAccount(ANA)
    open()
    expect(await screen.findByText(/^2 games were played in this browser/)).toBeTruthy()
    expect(called('/api/sync/past').some(({ body }) => String(body.games).includes('zebra'))).toBe(
      false,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Add 2 games' }))
    expect(await screen.findByText('Added 2 games')).toBeTruthy()
    expect([...currentGames().keys()]).toEqual([1, 2])
    await waitFor(() => expect(called('/api/sync/past').at(-1)?.body.games).toMatch(/zebra/))
  })

  it('says whether everything is saved', async () => {
    setAccount(ANA)
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: 5 })
    answers['POST /api/sync/past'] = refusal(500, 'server_error', 'Something went wrong')
    open()
    expect(await screen.findByText('1 game is waiting to be saved')).toBeTruthy()
    delete answers['POST /api/sync/past']
    fireEvent.click(screen.getByRole('button', { name: 'Save now' }))
    expect(await screen.findByText('All your games are saved')).toBeTruthy()
  })

  it('changes the name', async () => {
    setAccount(ANA)
    answers['PATCH /api/me'] = () => Response.json({ ...me, account: { ...ANA, name: 'Anna' } })
    open()
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Anna' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }))
    await waitFor(() => expect(currentAccount()?.name).toBe('Anna'))
  })

  it('signs out, and takes the games off this browser', async () => {
    setAccount(ANA)
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: 5 })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(await screen.findByLabelText('Email')).toBeTruthy()
    expect(currentAccount()).toBeNull()
    expect(currentGames().size).toBe(0)
    expect(Object.keys(localStorage).some((key) => key.includes('@ana'))).toBe(false)
  })

  it('stays signed out when an older answer comes late', async () => {
    setAccount(ANA)
    me = { ...NOBODY, account: ANA }
    const client = open()
    await screen.findByRole('button', { name: 'Sign out' })
    let arrive = () => {}
    slow = new Promise((resolve) => {
      arrive = resolve
    })
    void client.refetchQueries()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(currentAccount()).toBeNull())
    await act(async () => arrive())
    expect(await screen.findByLabelText('Email')).toBeTruthy()
    expect(currentAccount()).toBeNull()
  })

  it('says so when it could not sign out the other devices', async () => {
    setAccount(ANA)
    answers['POST /api/sign-out'] = refusal(401, 'signed_out', 'Sign in first')
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out on all devices' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Sign in first')
  })

  it('stays signed in when signing out did not reach the server', async () => {
    setAccount(ANA)
    answers['POST /api/sign-out'] = () => {
      throw new TypeError('offline')
    }
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect((await screen.findByRole('alert')).textContent).toBe('There is no connection')
    expect(currentAccount()).toEqual(ANA)
  })

  it('is gone here once the server has deleted it, whatever happens next', async () => {
    setAccount(ANA)
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: 5 })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }))
    answers['GET /api/me'] = () => {
      throw new TypeError('offline')
    }
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete everything' }))
    await waitFor(() => expect(currentAccount()).toBeNull())
    expect(currentGames().size).toBe(0)
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('can sign out on all devices', async () => {
    setAccount(ANA)
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out on all devices' }))
    await waitFor(() => expect(called('/api/sign-out')[0]?.body).toEqual({ everywhere: true }))
  })

  it('says when saving did not work', async () => {
    setAccount(ANA)
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: 5 })
    answers['POST /api/sync/past'] = refusal(500, 'server_error', 'Something went wrong')
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Save now' }))
    expect(await screen.findByText(/^That did not work/)).toBeTruthy()
  })

  it('puts the focus on the new heading when the page changes', async () => {
    setAccount(ANA)
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    const heading = await screen.findByRole('heading', { name: 'Sign in' })
    await waitFor(() => expect(document.activeElement).toBe(heading))
  })

  it('deletes only after a second press', async () => {
    setAccount(ANA)
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }))
    expect(calls.some(({ method }) => method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete everything' }))
    expect(await screen.findByLabelText('Email')).toBeTruthy()
    expect(currentAccount()).toBeNull()
  })

  it('keeps the games when the session has ended, and says what to do', async () => {
    setAccount(ANA)
    me = NOBODY
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: 5 })
    open()
    expect(await screen.findByText(/^You were signed out as ana@example\.test/)).toBeTruthy()
    expect(currentGames().size).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Remove this account from the browser' }))
    await waitFor(() => expect(currentAccount()).toBeNull())
  })

  it('takes the games of the person before off the browser', async () => {
    setAccount({ id: 'ben', name: 'Ben', email: 'ben@example.test' })
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: 5, sent: true })
    setAccount({ id: 'ben', name: 'Ben', email: 'ben@example.test', ended: true })
    open()
    expect(await screen.findByText('ana@example.test')).toBeTruthy()
    expect(currentAccount()).toEqual(ANA)
    expect(Object.keys(localStorage).some((key) => key.includes('@ben'))).toBe(false)
  })

  it('shows the last known account without a connection', async () => {
    setAccount(ANA)
    answers['GET /api/me'] = () => {
      throw new TypeError('offline')
    }
    open()
    expect(await screen.findByRole('heading', { name: 'Account' })).toBeTruthy()
    expect(screen.getByText('ana@example.test')).toBeTruthy()
  })
})

describe('the way to the account', () => {
  it('is at the top of every screen', async () => {
    open('/')
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeTruthy()
    setAccount(ANA)
    expect(await screen.findByRole('link', { name: 'Account' })).toBeTruthy()
  })

  it('shows after a few finished games, to guests only', async () => {
    for (const no of [1, 2, 3]) saveGame(no, { guesses: ['zebra'], hard: false, finishedAt: no })
    open('/play/past/3')
    expect(await screen.findByRole('link', { name: /^Sign in to sync your games/ })).toBeTruthy()
  })
})

describe('a board that went on elsewhere', () => {
  it('says so', async () => {
    saveGame(3, { guesses: ['crane'], hard: false, finishedAt: null })
    open('/play/past/3')
    await screen.findByRole('group', { name: 'Keyboard' })
    expect(screen.queryByText(/another device/)).toBeNull()
    saveGame(3, { guesses: ['crane', 'slate'], hard: false, finishedAt: null })
    expect(await screen.findByText('Continued on another device or tab')).toBeTruthy()
  })
})
