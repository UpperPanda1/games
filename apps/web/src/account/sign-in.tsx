import { type Me, passwordProblem, usernameProblem } from '@games/core'
import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { Link } from 'react-router'
import { useRemember } from '../lib/me.ts'
import { keyFrom } from '../lib/password.ts'
import { request } from '../lib/queries.ts'
import controls from '../ui/controls.module.css'
import { HumanCheck } from '../ui/human-check.tsx'
import styles from './account.module.css'
import { PasswordFields, sameTwice } from './password-fields.tsx'

/** Sends something and gets back who is signed in. */
export async function post(path: string, body: unknown): Promise<Me> {
  const response = await request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return response.json()
}

interface Props {
  me: Me
  /** Making a new account, not opening one. */
  creating: boolean
  onSwitch(): void
  /** The username that was last signed in here. */
  known: string
}

export function SignIn({ me: { open, human }, creating, onSwitch, known }: Props) {
  const [username, setUsername] = useState(known)
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const remember = useRemember()
  const enter = useMutation({
    mutationFn: async (): Promise<Me> => {
      if (!creating) {
        return post('/api/sign-in', { username, key: await keyFrom(password, username) })
      }
      const problem =
        usernameProblem(username) ??
        passwordProblem(password, username) ??
        sameTwice(password, again)
      if (problem) throw new Error(problem)
      const key = await keyFrom(password, username)
      return post('/api/sign-up', { username, key, ...(token && { human: token }) })
    },
    onSuccess: remember,
    onError: () => {
      // The answer of the check for robots works only once.
      setToken(null)
      setTries((n) => n + 1)
    },
  })

  if (!open) {
    return <p>Accounts are not open yet. Your games are kept in this browser.</p>
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!enter.isPending) enter.mutate()
  }
  const checked = creating && human !== null
  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.field}>
        <label htmlFor="username">Username</label>
        <input
          id="username"
          name="username"
          className={controls.input}
          required
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby={creating ? 'username-rule' : undefined}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
        {creating && (
          <p id="username-rule" className={styles.muted}>
            3 to 20 letters, numbers, - or _
          </p>
        )}
      </div>
      <PasswordFields
        fields={[
          {
            label: 'Password',
            value: password,
            onChange: setPassword,
            autoComplete: creating ? 'new-password' : 'current-password',
          },
          ...(creating
            ? [
                {
                  label: 'Password again',
                  value: again,
                  onChange: setAgain,
                  autoComplete: 'new-password' as const,
                },
              ]
            : []),
        ]}
      />
      {creating && (
        <p className={styles.notice}>
          Keep the password somewhere safe. The site does not know your email, so nobody can reset
          it for you.
        </p>
      )}
      {checked && <HumanCheck key={tries} siteKey={human} onToken={setToken} />}
      <button
        type="submit"
        className={controls.primary}
        disabled={enter.isPending || (checked && token === null)}
      >
        {enter.isPending ? 'One moment' : creating ? 'Create account' : 'Sign in'}
      </button>
      <ErrorText error={enter.error} />
      <p className={styles.switch}>
        {creating ? 'Have an account?' : 'New here?'}{' '}
        <button
          type="button"
          className={controls.button}
          disabled={enter.isPending}
          onClick={() => {
            enter.reset()
            onSwitch()
          }}
        >
          {creating ? 'Sign in' : 'Create an account'}
        </button>
      </p>
      <p className={styles.muted}>
        <Link to="/privacy">What is stored</Link>
      </p>
    </form>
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
