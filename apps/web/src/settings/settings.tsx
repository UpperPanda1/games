import { Link } from 'react-router'
import { useAccount } from '../lib/account.ts'
import { changeSettings, useSettings } from '../lib/settings.ts'
import { Choices } from '../ui/choices.tsx'
import styles from './settings.module.css'

export function SettingsPage() {
  const settings = useSettings()
  const account = useAccount()
  const saving = account && !account.ended
  return (
    <main className={styles.page}>
      <title>Settings</title>
      <h1>Settings</h1>
      <Choices
        legend="Colors"
        name="theme"
        value={settings.theme}
        options={[
          { value: 'dark', label: 'Dark' },
          { value: 'light', label: 'Light' },
          { value: 'auto', label: 'Match device' },
        ]}
        onChange={(theme) => changeSettings({ theme })}
      />
      <Choices
        legend="Contrast"
        name="contrast"
        value={settings.contrast}
        options={[
          { value: 'normal', label: 'Normal' },
          { value: 'high', label: 'High' },
        ]}
        onChange={(contrast) => changeSettings({ contrast })}
      />
      <Choices
        legend="Letters in the wrong place"
        name="tiles"
        value={settings.tiles}
        options={[
          { value: 'outline', label: 'Outline' },
          { value: 'solid', label: 'Solid' },
        ]}
        onChange={(tiles) => changeSettings({ tiles })}
      />
      <Choices
        legend="Keyboard"
        name="keyboard"
        value={settings.keyboard}
        options={[
          { value: 'normal', label: 'Normal' },
          { value: 'large', label: 'Large' },
        ]}
        onChange={(keyboard) => changeSettings({ keyboard })}
      />
      <div>
        <Choices
          legend="Hard mode for new games"
          name="hard"
          value={settings.hard}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'on', label: 'On' },
          ]}
          onChange={(hard) => changeSettings({ hard })}
        />
        <p className={styles.note}>
          Every hint you have been shown must be used in the next guess.
        </p>
      </div>
      <p className={styles.note}>
        {saving
          ? 'Your games are saved in your account. These settings are for this browser.'
          : 'Games are saved in this browser only. Clearing its data removes them.'}{' '}
        <Link to="/account">{saving ? 'Account' : 'Sign in'}</Link>
      </p>
    </main>
  )
}
