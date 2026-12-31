import type { Me } from '@games/core'
import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { Link } from 'react-router'
import { useRemember } from '../lib/me.ts'
import { request } from '../lib/queries.ts'
import controls from '../ui/controls.module.css'
import { HumanCheck } from '../ui/human-check.tsx'
import styles from './account.module.css'

const post = (path: string, body: unknown) =>
  request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const NOTE = 'code-sent-to'
const CODE_LIFE = 10 * 60_000

/** A phone may drop the page while the player reads the mail, so this survives a reload. */
function noteCode(email: string | null) {
  try {
    if (email === null) sessionStorage.removeItem(NOTE)
    else sessionStorage.setItem(NOTE, `${Date.now()} ${email}`)
  } catch {
    // Then a reload starts over.
  }
}

function codeOnItsWay(): string | null {
  try {
    const [, at, email] = /^(\d+) (.+)$/.exec(sessionStorage.getItem(NOTE) ?? '') ?? []
    return email !== undefined && Date.now() - Number(at) < CODE_LIFE ? email : null
  } catch {
    return null
  }
}

export function SignIn({ me: { ways, human }, email: known }: { me: Me; email: string }) {
  /** The address that a code went to. */
  const [asked, setAsked] = useState(codeOnItsWay)
  const [email, setEmail] = useState(asked ?? known)
  const change = (address: string | null) => {
    noteCode(address)
    setAsked(address)
  }
  const google = useMutation({
    mutationFn: async (): Promise<{ url: string }> =>
      (await post('/api/sign-in/google', {})).json(),
    onSuccess: ({ url }) => window.location.assign(url),
  })

  if (!ways.google && !ways.email) {
    return <p>Accounts are not open yet. Your games are kept in this browser.</p>
  }
  if (asked !== null) return <EnterCode email={asked} onBack={() => change(null)} />
  return (
    <div className={styles.form}>
      {ways.google && (
        <button
          type="button"
          className={controls.button}
          disabled={google.isPending}
          onClick={() => google.mutate()}
        >
          Continue with Google
        </button>
      )}
      <ErrorText error={google.error} />
      {ways.google && ways.email && <p className={styles.or}>or</p>}
      {ways.email && <AskForCode email={email} human={human} onChange={setEmail} onSent={change} />}
      <p className={styles.muted}>
        No password needed. <Link to="/privacy">What is stored</Link>
      </p>
    </div>
  )
}

interface AskProps {
  email: string
  human: string | null
  onChange(email: string): void
  onSent(email: string): void
}

function AskForCode({ email, human, onChange, onSent }: AskProps) {
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const ask = useMutation({
    mutationFn: () => post('/api/sign-in/code', { email, ...(token && { human: token }) }),
    onSuccess: () => onSent(email.trim()),
    onError: () => {
      setToken(null)
      setTries((n) => n + 1)
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!ask.isPending) ask.mutate()
  }
  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.field}>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          className={controls.input}
          required
          autoComplete="email"
          value={email}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {human && <HumanCheck key={tries} siteKey={human} onToken={setToken} />}
      <button
        type="submit"
        className={controls.primary}
        disabled={ask.isPending || (human !== null && token === null)}
      >
        Email me a code
      </button>
      <ErrorText error={ask.error} />
    </form>
  )
}

function EnterCode({ email, onBack }: { email: string; onBack(): void }) {
  const [code, setCode] = useState('')
  const remember = useRemember()
  const check = useMutation({
    mutationFn: async (digits: string): Promise<Me> =>
      (await post('/api/sign-in/email', { email, code: digits })).json(),
    onSuccess: (me) => {
      noteCode(null)
      remember(me)
    },
    onError: () => setCode(''),
  })
  // People paste the code with spaces, or let the phone fill it in.
  const enter = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 6)
    setCode(digits)
    if (digits.length === 6 && !check.isPending) check.mutate(digits)
  }
  return (
    <div className={styles.form}>
      <p>
        A code is on its way to <strong>{email}</strong>. It works for 10 minutes. If it does not
        come, look in the spam folder.
      </p>
      <div className={styles.field}>
        <label htmlFor="code">Six-digit code</label>
        <input
          id="code"
          className={`${controls.input} ${styles.code}`}
          inputMode="numeric"
          autoComplete="one-time-code"
          // biome-ignore lint/a11y/noAutofocus: the player has just asked for this step
          autoFocus
          value={code}
          readOnly={check.isPending}
          onChange={(event) => enter(event.target.value)}
        />
      </div>
      <ErrorText error={check.error} />
      <button type="button" className={controls.button} onClick={onBack}>
        New code or another address
      </button>
    </div>
  )
}

export function ErrorText({ error }: { error: Error | null }) {
  if (!error) return null
  return (
    <p className={styles.error} role="alert">
      {error.message}
    </p>
  )
}
