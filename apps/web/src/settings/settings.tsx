import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { GameLink } from '../app/game-link.tsx'
import { useGame } from '../app/games.ts'
import { useAccount } from '../lib/account.ts'
import { changeSettings, useSettings } from '../lib/settings.ts'
import { Arrow } from '../ui/arrow.tsx'
import { Choices } from '../ui/choices.tsx'
import controls from '../ui/controls.module.css'
import styles from './settings.module.css'

/** The router numbers the entries of a tab. Its own key also changes when an entry is replaced. */
const cameFromHere = () => Number(window.history.state?.idx) > 0

/** What holds for the whole site, then what the game of this page adds. */
function Page({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const { at } = useGame()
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
          onClick={() => (cameFromHere() ? navigate(-1) : navigate(at('/')))}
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
      {children}
      <p className={styles.note}>
        {saving
          ? 'Your games are saved in your account. These settings are for this browser.'
          : 'Games are saved in this browser only. Clearing its data removes them.'}{' '}
        <GameLink to="/account">{saving ? 'Account' : 'Sign in'}</GameLink>
      </p>
    </main>
  )
}

export function SettingsPage() {
  const settings = useSettings()
  return (
    <Page>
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
    </Page>
  )
}

export function Settings2048() {
  const settings = useSettings()
  return (
    <Page>
      <div>
        <Choices
          legend="Moving tiles"
          name="motion"
          value={settings.motion}
          options={[
            { value: 'on', label: 'Slide' },
            { value: 'off', label: 'Jump' },
          ]}
          onChange={(motion) => changeSettings({ motion })}
        />
        <p className={styles.note}>They always jump if your device asks for less motion.</p>
      </div>
      <div>
        <Choices
          legend="Buttons for moving"
          name="pad"
          value={settings.pad}
          options={[
            { value: 'off', label: 'Hidden' },
            { value: 'on', label: 'Shown' },
          ]}
          onChange={(pad) => changeSettings({ pad })}
        />
        <p className={styles.note}>Four buttons under the board, beside swiping and the keys.</p>
      </div>
    </Page>
  )
}
