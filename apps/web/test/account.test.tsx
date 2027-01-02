import type { Me } from '@games/core'
import { encodePack } from '@games/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../src/app/routes.tsx'
import { currentAccount, setAccount } from '../src/lib/account.ts'
import { currentGames, saveGame } from '../src/lib/games.ts'
import { keyFrom } from '../src/lib/password.ts'
import { createQueryClient } from '../src/lib/queries.ts'

const ANA = { id: 'ana', name: 'Ana', username: 'ana_b' }
const NOBODY: Me = { account: null, open: true, human: null }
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
      if (path === '/api/sign-in' || path === '/api/sign-up') me = { ...me, account: ANA }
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

function open(path = '/words/account') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const client = createQueryClient({ retryDelay: 0 })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return client
}

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('signing in', () => {
  it('sends a key made from the password, never the password', async () => {
    open()
    expect(await screen.findByLabelText('Username')).toHaveProperty('autocomplete', 'username')
    fill('Username', 'Ana_B')
    fill('Password', 'correct horse')
    press('Sign in')
    expect(await screen.findByRole('heading', { name: 'Account' })).toBeTruthy()
    expect(called('/api/sign-in')[0]?.body).toEqual({
      username: 'Ana_B',
      key: await keyFrom('correct horse', 'ana_b'),
    })
    expect(JSON.stringify(calls)).not.toContain('correct horse')
    expect(currentAccount()).toEqual(ANA)
  })

  it('says what was wrong, and keeps what was typed for another try', async () => {
    answers['POST /api/sign-in'] = refusal(401, 'wrong_password', 'The password is wrong')
    open()
    await screen.findByLabelText('Username')
    fill('Username', 'ana_b')
    fill('Password', 'wrong horse')
    press('Sign in')
    expect((await screen.findByRole('alert')).textContent).toBe('The password is wrong')
    expect(screen.getByLabelText('Password')).toHaveProperty('value', 'wrong horse')
    delete answers['POST /api/sign-in']
    fill('Password', 'correct horse')
    press('Sign in')
    expect(await screen.findByRole('heading', { name: 'Account' })).toBeTruthy()
  })

  it('sends one request, however often the button is pressed', async () => {
    open()
    await screen.findByLabelText('Username')
    fill('Username', 'ana_b')
    fill('Password', 'correct horse')
    press('Sign in')
    const button = screen.getByRole('button', { name: 'Sign in' })
    await waitFor(() => expect(button).toHaveProperty('disabled', true))
    fireEvent.submit(button.closest('form') ?? button)
    await screen.findByRole('heading', { name: 'Account' })
    expect(called('/api/sign-in')).toHaveLength(1)
  })

  it('can show the password', async () => {
    open()
    expect(await screen.findByLabelText('Password')).toHaveProperty('type', 'password')
    fireEvent.click(screen.getByLabelText('Show password'))
    expect(screen.getByLabelText('Password')).toHaveProperty('type', 'text')
  })

  it('says so when accounts are not open', async () => {
    me = { ...NOBODY, open: false }
    open()
    expect(await screen.findByText(/^Accounts are not open yet/)).toBeTruthy()
    expect(screen.queryByLabelText('Username')).toBeNull()
  })

  it('works out what is wrong when there is no connection', async () => {
    answers['GET /api/me'] = () => {
      throw new TypeError('offline')
    }
    open()
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})

describe('making an account', () => {
  async function newAccount(username: string, password: string, again = password) {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Create an account' }))
    fill('Username', username)
    fill('Password', password)
    fill('Password again', again)
  }

  it('takes a username and a password, and signs in at once', async () => {
    await newAccount('Ana_B', 'correct horse')
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Create account' }))
    expect(screen.getByLabelText('Password')).toHaveProperty('autocomplete', 'new-password')
    expect(screen.getByText(/nobody can reset it for you/)).toBeTruthy()
    press('Create account')
    expect(await screen.findByRole('heading', { name: 'Account' })).toBeTruthy()
    expect(called('/api/sign-up')[0]?.body).toEqual({
      username: 'Ana_B',
      key: await keyFrom('correct horse', 'ana_b'),
    })
  })

  it.each([
    ['an', 'correct horse', undefined, /^A username has 3 to 20/],
    ['ana_b', 'short', undefined, /at least 8 characters/],
    ['ana_banana', 'ana_banana', undefined, /too easy to guess/],
    ['ana_b', 'correct horse', 'correct hrose', /are not the same/],
  ])('stops %s with %s here, without a request', async (username, password, again, problem) => {
    await newAccount(username, password, again)
    press('Create account')
    expect((await screen.findByRole('alert')).textContent).toMatch(problem)
    expect(called('/api/sign-up')).toHaveLength(0)
  })

  it('asks to sign in, not to make another account, after signing out', async () => {
    await newAccount('ana_b', 'correct horse')
    press('Create account')
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(screen.queryByLabelText('Password again')).toBeNull()
  })

  it('cannot turn to the other form while a request is running', async () => {
    await newAccount('ana_b', 'correct horse')
    const other = screen.getByRole('button', { name: 'Sign in' })
    press('Create account')
    await waitFor(() => expect(other).toHaveProperty('disabled', true))
    expect(await screen.findByRole('heading', { name: 'Account' })).toBeTruthy()
  })

  it('says when the name is gone, and forgets that on the way to signing in', async () => {
    answers['POST /api/sign-up'] = refusal(409, 'taken', 'Someone has this username already')
    await newAccount('ana_b', 'correct horse')
    press('Create account')
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Someone has this/)
    press('Sign in')
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByLabelText('Username')).toHaveProperty('value', 'ana_b')
    expect(screen.queryByLabelText('Password again')).toBeNull()
  })

  it('says what stops the check for robots, and can try again', async () => {
    me = { ...NOBODY, human: 'site-key' }
    await newAccount('ana_b', 'correct horse')
    expect(screen.getByRole('button', { name: 'Create account' })).toHaveProperty('disabled', true)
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
    press('Try again')
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    act(() => pass('a-token'))
    press('Create account')
    await screen.findByRole('heading', { name: 'Account' })
    expect(called('/api/sign-up')[0]?.body).toMatchObject({ human: 'a-token' })
    delete window.turnstile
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

  it('changes the password with the current one, and empties the form', async () => {
    setAccount(ANA)
    open()
    await screen.findByRole('heading', { name: 'Change password' })
    fill('Current password', 'correct horse')
    fill('New password', 'battery staple')
    fill('New password again', 'battery stable')
    press('Change password')
    expect((await screen.findByRole('alert')).textContent).toMatch(/are not the same/)
    expect(called('/api/me/password')).toHaveLength(0)

    fill('New password again', 'battery staple')
    press('Change password')
    expect(await screen.findByText(/^Password changed/)).toBeTruthy()
    expect(called('/api/me/password')[0]?.body).toEqual({
      current: await keyFrom('correct horse', 'ana_b'),
      next: await keyFrom('battery staple', 'ana_b'),
    })
    expect(screen.getByLabelText('Current password')).toHaveProperty('value', '')
  })

  it('does not take the old password as the new one', async () => {
    setAccount(ANA)
    open()
    await screen.findByRole('heading', { name: 'Change password' })
    for (const label of ['Current password', 'New password', 'New password again']) {
      fill(label, 'correct horse')
    }
    press('Change password')
    expect((await screen.findByRole('alert')).textContent).toBe('That is your current password')
    expect(called('/api/me/password')).toHaveLength(0)
  })

  it.each([
    ['POST /api/me/password', 'Change password'],
    ['PATCH /api/me', 'Save name'],
  ])('asks to sign in again when %s finds no session', async (route, button) => {
    setAccount(ANA)
    answers[route] = refusal(401, 'signed_out', 'Sign in first')
    open()
    await screen.findByRole('heading', { name: 'Change password' })
    fill('Name', 'Anna')
    fill('Current password', 'correct horse')
    fill('New password', 'battery staple')
    fill('New password again', 'battery staple')
    press(button)
    expect(await screen.findByText(/^You were signed out as ana_b/)).toBeTruthy()
    expect(screen.getByLabelText('Username')).toHaveProperty('value', 'ana_b')
  })

  it('signs out, and takes the games off this browser', async () => {
    setAccount(ANA)
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: 5 })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(await screen.findByLabelText('Username')).toBeTruthy()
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
    expect(await screen.findByLabelText('Username')).toBeTruthy()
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
    expect(await screen.findByLabelText('Username')).toBeTruthy()
    expect(currentAccount()).toBeNull()
  })

  it('keeps the games when the session has ended, and says what to do', async () => {
    setAccount(ANA)
    me = NOBODY
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: 5 })
    open()
    expect(await screen.findByText(/^You were signed out as ana_b/)).toBeTruthy()
    expect(currentGames().size).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Remove this account from the browser' }))
    await waitFor(() => expect(currentAccount()).toBeNull())
  })

  it('takes the games of the person before off the browser', async () => {
    setAccount({ id: 'ben', name: 'Ben', username: 'ben' })
    saveGame(1, { guesses: ['zebra'], hard: false, finishedAt: 5, sent: true })
    setAccount({ id: 'ben', name: 'Ben', username: 'ben', ended: true })
    open()
    expect(await screen.findByText('Signed in as ana_b')).toBeTruthy()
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
    expect(screen.getByText('Signed in as ana_b')).toBeTruthy()
  })
})

describe('the way to the account', () => {
  it('is at the top of every screen', async () => {
    open('/words')
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeTruthy()
    setAccount(ANA)
    expect(await screen.findByRole('link', { name: 'Account' })).toBeTruthy()
  })

  it('shows after a few finished games, to guests only', async () => {
    for (const no of [1, 2, 3]) saveGame(no, { guesses: ['zebra'], hard: false, finishedAt: no })
    open('/words/play/past/3')
    expect(await screen.findByRole('link', { name: /^Sign in to sync your games/ })).toBeTruthy()
  })
})

describe('a board that went on elsewhere', () => {
  it('says so', async () => {
    saveGame(3, { guesses: ['crane'], hard: false, finishedAt: null })
    open('/words/play/past/3')
    await screen.findByRole('group', { name: 'Keyboard' })
    expect(screen.queryByText(/another device/)).toBeNull()
    saveGame(3, { guesses: ['crane', 'slate'], hard: false, finishedAt: null })
    expect(await screen.findByText('Continued on another device or tab')).toBeTruthy()
  })
})
