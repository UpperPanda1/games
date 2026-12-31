import { useId, useState } from 'react'
import controls from '../ui/controls.module.css'
import styles from './account.module.css'

interface Field {
  label: string
  value: string
  onChange(value: string): void
  /** Tells a password manager whether to fill in the old one or to offer a new one. */
  autoComplete: 'current-password' | 'new-password'
}

/** One or more passwords, hidden or shown together. */
export function PasswordFields({ fields }: { fields: readonly Field[] }) {
  const [shown, setShown] = useState(false)
  const id = useId()
  return (
    <>
      {fields.map(({ label, value, onChange, autoComplete }, i) => (
        <div key={label} className={styles.field}>
          <label htmlFor={`${id}-${i}`}>{label}</label>
          <input
            id={`${id}-${i}`}
            type={shown ? 'text' : 'password'}
            className={controls.input}
            required
            autoComplete={autoComplete}
            autoCapitalize="none"
            spellCheck={false}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
      ))}
      <label className={styles.show}>
        <input
          type="checkbox"
          checked={shown}
          onChange={(event) => setShown(event.target.checked)}
        />
        Show password
      </label>
    </>
  )
}

/** With no way back from a typing mistake, a new password is typed twice. */
export function sameTwice(password: string, again: string): string | null {
  return password === again ? null : 'The two passwords are not the same'
}
