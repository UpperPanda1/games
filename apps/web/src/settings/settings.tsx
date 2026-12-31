import { changeSettings, useSettings } from '../lib/settings.ts'
import { Choices } from '../ui/choices.tsx'
import styles from './settings.module.css'

const ON_OFF = [
  { value: 'off', label: 'Off' },
  { value: 'on', label: 'On' },
] as const

export function SettingsPage() {
  const { theme, hard } = useSettings()
  return (
    <main className={styles.page}>
      <title>Settings</title>
      <h1>Settings</h1>
      <Choices
        legend="Colors"
        name="theme"
        value={theme}
        options={[
          { value: 'dark', label: 'Dark' },
          { value: 'light', label: 'Light' },
          { value: 'auto', label: 'Match device' },
        ]}
        onChange={(value) => changeSettings({ theme: value })}
      />
      <div>
        <Choices
          legend="Hard mode for new games"
          name="hard"
          value={hard ? 'on' : 'off'}
          options={ON_OFF}
          onChange={(value) => changeSettings({ hard: value === 'on' })}
        />
        <p className={styles.note}>
          Every hint you have been shown must be used in the next guess.
        </p>
      </div>
      <p className={styles.note}>
        Games are saved in this browser only. Clearing its data removes them.
      </p>
    </main>
  )
}
