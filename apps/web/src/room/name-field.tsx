import controls from '../ui/controls.module.css'
import styles from './rooms.module.css'

export function NameField({ value, onChange }: { value: string; onChange(value: string): void }) {
  return (
    <div className={styles.field}>
      <label htmlFor="name">Your name</label>
      <input
        id="name"
        className={controls.input}
        value={value}
        required
        // At least one character that is not a space.
        pattern=".*\S.*"
        maxLength={20}
        autoComplete="nickname"
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}
