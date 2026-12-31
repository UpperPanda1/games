import { Link, useNavigate } from 'react-router'
import { useAccount } from '../lib/account.ts'
import { changeSettings, useSettings } from '../lib/settings.ts'
import { Arrow } from '../ui/arrow.tsx'
import { Choices } from '../ui/choices.tsx'
import controls from '../ui/controls.module.css'
import styles from './settings.module.css'

/** The router numbers the entries of a tab. Its own key also changes when an entry is replaced. */
const cameFromHere = () => Number(window.history.state?.idx) > 0

export function SettingsPage() {
  const navigate = useNavigate()
  const settings = useSettings()
  const account = useAccount()
  const saving = account && !account.ended
  return (
    <main className={styles.page}>
      <title>Settings</title>
      <div>
        <button
          type="button"
          className={controls.back}
          onClick={() => (cameFromHere() ? navigate(-1) : navigate('/'))}
        >
          <Arrow to="left" />
          Back
        </button>
        <h1>Settings</h1>
      </div>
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
      <div>
        <Choices
          legend="Color scheme"
          name="palette"
          value={settings.palette}
          options={[
            { value: 'green', label: 'Green and yellow' },
            { value: 'blue', label: 'Blue and orange' },
          ]}
          onChange={(palette) => changeSettings({ palette })}
        />
        <p className={styles.note}>
          Blue and orange are easier to tell apart if you are color-blind.
        </p>
      </div>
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
        name="near"
        value={settings.near}
        options={[
          { value: 'solid', label: 'Solid' },
          { value: 'outline', label: 'Outline' },
        ]}
        onChange={(near) => changeSettings({ near })}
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
