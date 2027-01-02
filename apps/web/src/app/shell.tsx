import { type MouseEvent, useEffect } from 'react'
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { useAccount } from '../lib/account.ts'
import { useWaiting } from '../lib/requests.ts'
import { wakeWords } from '../lib/sync.ts'
import { wake2048 } from '../lib/sync-2048.ts'
import { updates, useUpdateReady } from '../lib/updates.ts'
import { GAME_2048, notePlayed, useGame } from './games.ts'
import styles from './shell.module.css'
import { Switcher } from './switcher.tsx'

/** Without the browser's own jump, which would add an entry that the router cannot go back over. */
function skip(event: MouseEvent) {
  event.preventDefault()
  document.getElementById('content')?.focus()
}

export function Shell() {
  const { pathname } = useLocation()
  const account = useAccount()
  const waiting = useWaiting()
  const updateReady = useUpdateReady()
  const { game, path, at } = useGame()
  const playing = game.playing.test(path)
  /** Carries the visible underline too. */
  const here = (own: RegExp) => (own.test(path) ? 'page' : undefined)

  useEffect(() => notePlayed(pathname), [pathname])
  // The other game may have been played elsewhere since.
  useEffect(() => (game === GAME_2048 ? wake2048 : wakeWords)(), [game])

  return (
    <div
      className={playing ? `${styles.shell} ${styles.playing}` : styles.shell}
      data-game={game === GAME_2048 ? '2048' : 'words'}
      data-room={/^\/r\//.test(path) || undefined}
    >
      {/* biome-ignore lint/a11y/useValidAnchor: it does lead to a place on the page */}
      <a className={styles.skip} href="#content" onClick={skip}>
        Skip to content
      </a>
      <header className={styles.bar}>
        <Switcher />
        <nav aria-label="Main">
          {game.sections.map(({ name, to, own }) => (
            <Link key={to} className={styles.link} to={at(to)} aria-current={here(own)}>
              {name}
              {to === '/friends' && waiting > 0 && (
                <span className={styles.count}>
                  {waiting}
                  <span className="sr-only"> waiting for an answer</span>
                </span>
              )}
            </Link>
          ))}
        </nav>
        <Link className={styles.link} to={at('/settings')} aria-current={here(/^\/settings$/)}>
          Settings
        </Link>
        <Link
          className={`${styles.link} ${styles.account}`}
          to={at('/account')}
          aria-current={here(/^\/account$/)}
        >
          {account && !account.ended ? 'Account' : 'Sign in'}
        </Link>
      </header>
      <div role="status">
        {updateReady && !playing && (
          <p className={styles.update}>
            A new version is ready.{' '}
            <button type="button" onClick={() => updates.apply()}>
              Reload
            </button>
          </p>
        )}
      </div>
      <div className={styles.content} id="content" tabIndex={-1}>
        <Outlet />
      </div>
      <footer className={styles.foot}>
        {game === GAME_2048
          ? 'After the open game 2048 by Gabriele Cirulli.'
          : 'Unofficial, and not linked to The New York Times, which owns the Wordle name.'}{' '}
        <Link to={at('/about')}>About this site</Link> <Link to={at('/privacy')}>Privacy</Link>
      </footer>
      <ScrollRestoration />
    </div>
  )
}
