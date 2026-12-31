import { type Account, LONGEST_NAME, type Me, passwordProblem } from '@games/core'
import { useMutation } from '@tanstack/react-query'
import { type FormEvent, type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Problem } from '../app/problem.tsx'
import { useAccount } from '../lib/account.ts'
import { addGuestGames, guestGames, useGames } from '../lib/games.ts'
import { noteEnd, useForget, useMe, useRemember } from '../lib/me.ts'
import { keyFrom } from '../lib/password.ts'
import { request } from '../lib/queries.ts'
import { syncGames } from '../lib/sync.ts'
import controls from '../ui/controls.module.css'
import { ErrorText } from '../ui/error-text.tsx'
import styles from './account.module.css'
import { PasswordFields, sameTwice } from './password-fields.tsx'
import { post, SignIn } from './sign-in.tsx'

const games = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'game' : 'games'}`

export function AccountPage() {
  const me = useMe()
  const account = useAccount()
  const [creating, setCreating] = useState(false)
  const shown = useRef(0)
  const signedIn = account !== null && !account.ended

  // Whoever has an account now will want to sign in next time.
  if (signedIn && creating) setCreating(false)
  // Without a connection the last known account still shows.
  if (signedIn) return <Signed account={account} shown={shown} />
  if (me.isError) {
    return (
      <Problem title="The account page did not load" retry={() => me.refetch()}>
        {me.error.message}.
      </Problem>
    )
  }
  if (!me.data) return <main className={styles.page} aria-busy="true" />
  const title = creating ? 'Create account' : 'Sign in'
  return (
    <main className={styles.page}>
      <title>{title}</title>
      <div>
        <Heading key={title} shown={shown}>
          {title}
        </Heading>
        <p>Have your games on every device you use. Playing works without an account too.</p>
      </div>
      {account && <Ended username={account.username} />}
      <SignIn
        me={me.data}
        creating={creating}
        onSwitch={() => setCreating(!creating)}
        known={account?.username ?? ''}
      />
    </main>
  )
}

interface HeadingProps {
  children: string
  /** How many headings this page has shown so far. */
  shown: RefObject<number>
}

/** Takes the focus when the page changes under the player, so that screen readers follow. */
function Heading({ children, shown }: HeadingProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (shown.current > 0) heading.current?.focus()
    shown.current++
  }, [shown])
  return (
    <h1 ref={heading} tabIndex={-1}>
      {children}
    </h1>
  )
}

/** Stands above the sign-in when the session is over, for whatever reason. */
function Ended({ username }: { username: string }) {
  const forget = useForget()
  const unsaved = [...useGames().values()].filter(({ sent }) => !sent).length
  return (
    <div className={styles.notice}>
      <p>
        You were signed out as {username}. The games are still in this browser. Sign in again to
        save new ones.
      </p>
      {unsaved > 0 && (
        <p>
          {games(unsaved)} {unsaved === 1 ? 'was' : 'were'} not saved yet, and{' '}
          {unsaved === 1 ? 'goes' : 'go'} too if you remove the account here.
        </p>
      )}
      <p>
        <button type="button" className={controls.button} onClick={() => forget('all')}>
          Remove this account from the browser
        </button>
      </p>
    </div>
  )
}

interface Added {
  added: number
  known: number
}

function Signed({ account, shown }: { account: Account; shown: RefObject<number> }) {
  const [added, setAdded] = useState<Added | null>(null)
  // Someone who came from the friends page wants to go on there.
  const back: unknown = useLocation().state?.back
  return (
    <main className={styles.page}>
      <title>Account</title>
      <div>
        <Heading shown={shown}>Account</Heading>
        <p className={styles.muted}>Signed in as {account.username}</p>
        <Saved />
      </div>
      {typeof back === 'string' && back.startsWith('/friends') && (
        <div>
          <Link className={controls.primary} to={back}>
            Go on to your friends
          </Link>
        </div>
      )}
      <GuestGames added={added} onAdded={setAdded} />
      <Name key={account.name} account={account} />
      <ChangePassword username={account.username} />
      <SignOut />
      <section className={controls.panel}>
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
  const save = useMutation({
    mutationFn: async () => {
      if (!(await syncGames())) throw new Error('That did not work. They stay here until it does')
    },
  })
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
      {waiting > 0 && <ErrorText error={save.error} />}
    </div>
  )
}

interface GuestProps {
  added: Added | null
  onAdded(result: Added): void
}

function GuestGames({ added, onAdded }: GuestProps) {
  // Read again after they were added.
  const count = useMemo(() => guestGames().size, [added])
  if (count === 0) {
    if (!added) return null
    const { known } = added
    return (
      <p role="status">
        Added {games(added.added)}
        {known > 0 &&
          `. Your account already had a better copy of ${known === 1 ? 'one more' : `${known} more`}`}
      </p>
    )
  }
  return (
    <section className={controls.panel}>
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
    onError: noteEnd,
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!save.isPending) save.mutate()
  }
  return (
    <form className={`${controls.panel} ${styles.form}`} onSubmit={submit}>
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

function ChangePassword({ username }: { username: string }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const remember = useRemember()
  const change = useMutation({
    mutationFn: async () => {
      const problem =
        passwordProblem(next, username) ??
        sameTwice(next, again) ??
        (next === current ? 'That is your current password' : null)
      if (problem) throw new Error(problem)
      const [from, to] = await Promise.all([keyFrom(current, username), keyFrom(next, username)])
      return post('/api/me/password', { current: from, next: to })
    },
    onSuccess: (me) => {
      remember(me)
      for (const empty of [setCurrent, setNext, setAgain]) empty('')
    },
    onError: noteEnd,
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!change.isPending) change.mutate()
  }
  return (
    <section className={controls.panel}>
      <h2>Change password</h2>
      <form className={styles.form} onSubmit={submit}>
        {/* Tells a password manager which entry to update. */}
        <input type="text" autoComplete="username" value={username} readOnly hidden />
        <PasswordFields
          fields={[
            {
              label: 'Current password',
              value: current,
              onChange: setCurrent,
              autoComplete: 'current-password',
            },
            {
              label: 'New password',
              value: next,
              onChange: setNext,
              autoComplete: 'new-password',
            },
            {
              label: 'New password again',
              value: again,
              onChange: setAgain,
              autoComplete: 'new-password',
            },
          ]}
        />
        <button type="submit" className={controls.button} disabled={change.isPending}>
          {change.isPending ? 'One moment' : 'Change password'}
        </button>
        <p role="status">
          {change.isSuccess && 'Password changed. Your other devices are signed out.'}
        </p>
        <ErrorText error={change.error} />
      </form>
    </section>
  )
}

function SignOut() {
  const forget = useForget()
  const unsaved = [...useGames().values()].filter(({ sent }) => !sent).length
  const leave = useMutation({
    mutationFn: async (everywhere: boolean) => {
      await syncGames()
      await request('/api/sign-out', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ everywhere }),
      })
    },
    onSuccess: () => forget('sent'),
  })
  return (
    <section className={controls.panel}>
      <h2>Sign out</h2>
      <p>
        Your games stay in your account and leave this browser.
        {unsaved > 0 &&
          ` ${games(unsaved)} not saved yet ${unsaved === 1 ? 'waits' : 'wait'} here until you sign in again.`}
      </p>
      <div className={styles.row}>
        <button
          type="button"
          className={controls.button}
          disabled={leave.isPending}
          onClick={() => leave.mutate(false)}
        >
          Sign out
        </button>
        <button
          type="button"
          className={controls.button}
          disabled={leave.isPending}
          onClick={() => leave.mutate(true)}
        >
          Sign out on all devices
        </button>
      </div>
      <ErrorText error={leave.error} />
    </section>
  )
}

function Delete() {
  const [sure, setSure] = useState(false)
  const forget = useForget()
  const erase = useMutation({
    mutationFn: () => request('/api/me', { method: 'DELETE' }),
    onSuccess: () => forget('all'),
  })
  return (
    <section className={controls.panel}>
      <h2>Delete account</h2>
      <p>
        {sure
          ? 'The server erases your account and every game in it at once. This cannot be undone. Another device that is signed in keeps its copy until you remove the account there.'
          : 'Removes your account and all its games for good.'}
      </p>
      <div className={styles.row}>
        {sure ? (
          <>
            <button
              type="button"
              className={controls.danger}
              disabled={erase.isPending}
              onClick={() => erase.mutate()}
            >
              Yes, delete everything
            </button>
            <button
              type="button"
              className={controls.button}
              // biome-ignore lint/a11y/noAutofocus: the button that had the focus is gone
              autoFocus
              onClick={() => setSure(false)}
            >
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
