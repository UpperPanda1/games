import { type Account, LONGEST_NAME, type Me } from '@games/core'
import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Problem } from '../app/problem.tsx'
import { useAccount } from '../lib/account.ts'
import { addGuestGames, forgetAccount, guestGames, useGames } from '../lib/games.ts'
import { useMe, useRemember } from '../lib/me.ts'
import { request } from '../lib/queries.ts'
import { syncGames } from '../lib/sync.ts'
import controls from '../ui/controls.module.css'
import styles from './account.module.css'
import { ErrorText, SignIn } from './sign-in.tsx'

const games = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'game' : 'games'}`

export function AccountPage() {
  const me = useMe()
  const account = useAccount()
  const [params] = useSearchParams()

  // Without a connection the last known account still shows.
  if (account && !account.ended) return <Signed account={account} />
  if (me.isError) {
    return (
      <Problem title="The account page did not load" retry={() => me.refetch()}>
        {me.error.message}.
      </Problem>
    )
  }
  if (!me.data) return <main className={styles.page} aria-busy="true" />
  return (
    <main className={styles.page}>
      <title>Sign in</title>
      <div>
        <h1>Sign in</h1>
        <p>Have your games on every device you use. Playing works without an account too.</p>
      </div>
      {params.has('error') && (
        <p className={styles.error} role="alert">
          Signing in with Google did not work. Try again, or use a code by email.
        </p>
      )}
      {account && (
        <div className={styles.notice}>
          <p>
            You were signed out as {account.email}. Your games are still in this browser, and new
            ones are saved again once you sign in.
          </p>
          <p>
            <button type="button" className={controls.button} onClick={() => forgetAccount('sent')}>
              Remove this account from the browser
            </button>
          </p>
        </div>
      )}
      <SignIn me={me.data} email={account?.email ?? ''} />
    </main>
  )
}

function Signed({ account }: { account: Account }) {
  const [added, setAdded] = useState<number | null>(null)
  return (
    <main className={styles.page}>
      <title>Account</title>
      <div>
        <h1>Account</h1>
        <p className={styles.muted}>{account.email}</p>
        <Saved />
      </div>
      <GuestGames added={added} onAdded={setAdded} />
      <Name key={account.name} account={account} />
      <SignOut />
      <section>
        <h2>Your data</h2>
        <p>
          Download your account and all games as one file, or delete them.{' '}
          <Link to="/privacy">What is stored</Link>
        </p>
        <div className={styles.row}>
          <a className={controls.button} href="/api/me/export" download>
            Download everything
          </a>
        </div>
      </section>
      <Delete />
    </main>
  )
}

/** Whether the server has everything that is on this device. */
function Saved() {
  const all = useGames()
  const waiting = [...all.values()].filter(({ sent }) => !sent).length
  const save = useMutation({ mutationFn: () => syncGames() })
  return (
    <div className={styles.row}>
      <p role="status">
        {waiting === 0
          ? 'All your games are saved'
          : `${games(waiting)} ${waiting === 1 ? 'is' : 'are'} waiting to be saved`}
      </p>
      {waiting > 0 && (
        <button
          type="button"
          className={controls.button}
          disabled={save.isPending}
          onClick={() => save.mutate()}
        >
          Save now
        </button>
      )}
    </div>
  )
}

interface GuestProps {
  added: number | null
  onAdded(count: number): void
}

function GuestGames({ added, onAdded }: GuestProps) {
  // Read again after they were added.
  const count = useMemo(() => guestGames().size, [added])
  if (count === 0) return added === null ? null : <p role="status">Added {games(added)}</p>
  return (
    <section>
      <h2>Games from before</h2>
      <p>
        {games(count)} {count === 1 ? 'was' : 'were'} played in this browser without an account.
        Where your account has the same puzzle, the one finished first stays.
      </p>
      <div className={styles.row}>
        <button
          type="button"
          className={controls.primary}
          onClick={() => {
            onAdded(addGuestGames())
            syncGames()
          }}
        >
          Add {games(count)}
        </button>
      </div>
    </section>
  )
}

function Name({ account }: { account: Account }) {
  const [name, setName] = useState(account.name)
  const remember = useRemember()
  const save = useMutation({
    mutationFn: async (): Promise<Me> => {
      const response = await request('/api/me', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      return response.json()
    },
    onSuccess: remember,
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!save.isPending) save.mutate()
  }
  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={`${styles.row} ${styles.field}`}>
        <div className={styles.field}>
          <label htmlFor="name">Name</label>
          <input
            id="name"
            className={controls.input}
            value={name}
            required
            pattern=".*\S.*"
            maxLength={LONGEST_NAME}
            autoComplete="nickname"
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <button
          type="submit"
          className={controls.button}
          disabled={save.isPending || name.trim() === account.name}
        >
          Save name
        </button>
      </div>
      <p className={styles.muted}>Filled in for you when you join a room.</p>
      <ErrorText error={save.error} />
    </form>
  )
}

function SignOut() {
  const remember = useRemember()
  const leave = useMutation({
    mutationFn: async () => {
      await syncGames()
      await request('/api/sign-out', { method: 'POST' })
      const me: Me = await (await request('/api/me')).json()
      return me
    },
    onSuccess: (me) => {
      forgetAccount('sent')
      remember(me)
    },
  })
  return (
    <section>
      <h2>This browser</h2>
      <p>Signing out takes your games off this browser. They stay in your account.</p>
      <div className={styles.row}>
        <button
          type="button"
          className={controls.button}
          disabled={leave.isPending}
          onClick={() => leave.mutate()}
        >
          Sign out
        </button>
      </div>
      <ErrorText error={leave.error} />
    </section>
  )
}

function Delete() {
  const [sure, setSure] = useState(false)
  const remember = useRemember()
  const erase = useMutation({
    mutationFn: async () => {
      await request('/api/me', { method: 'DELETE' })
      const me: Me = await (await request('/api/me')).json()
      return me
    },
    onSuccess: (me) => {
      forgetAccount('all')
      remember(me)
    },
  })
  return (
    <section>
      <h2>Delete account</h2>
      <p>
        {sure
          ? 'Your account and every game in it will be gone at once, on all devices. This cannot be undone.'
          : 'Removes your account and all its games for good.'}
      </p>
      <div className={styles.row}>
        {sure ? (
          <>
            <button
              type="button"
              className={styles.danger}
              disabled={erase.isPending}
              onClick={() => erase.mutate()}
            >
              Yes, delete everything
            </button>
            <button type="button" className={controls.button} onClick={() => setSure(false)}>
              Keep my account
            </button>
          </>
        ) : (
          <button type="button" className={controls.button} onClick={() => setSure(true)}>
            Delete account
          </button>
        )}
      </div>
      <ErrorText error={erase.error} />
    </section>
  )
}
