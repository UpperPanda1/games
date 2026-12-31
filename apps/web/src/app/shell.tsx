import type { MouseEvent } from 'react'
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { useAccount } from '../lib/account.ts'
import { useWaiting } from '../lib/requests.ts'
import { updates, useUpdateReady } from '../lib/updates.ts'
import { SITE_NAME } from '../site.ts'
import { SECTIONS } from './sections.ts'
import styles from './shell.module.css'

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
  const playing = /^\/(play|r)\//.test(pathname)
  /** Carries the visible underline too. */
  const here = (own: RegExp) => (own.test(pathname) ? 'page' : undefined)
  return (
    <div className={playing ? `${styles.shell} ${styles.playing}` : styles.shell}>
      {/* biome-ignore lint/a11y/useValidAnchor: it does lead to a place on the page */}
      <a className={styles.skip} href="#content" onClick={skip}>
        Skip to content
      </a>
      <header className={styles.bar}>
        <Link className={styles.name} to="/">
          {SITE_NAME}
        </Link>
        <nav aria-label="Main">
          {SECTIONS.map(({ name, to, own }) => (
            <Link key={to} className={styles.link} to={to} aria-current={here(own)}>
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
        <Link className={styles.link} to="/settings" aria-current={here(/^\/settings$/)}>
          Settings
        </Link>
        <Link
          className={`${styles.link} ${styles.account}`}
          to="/account"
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
        Unofficial, and not linked to The New York Times, which owns the Wordle name.{' '}
        <Link to="/about">About this site</Link> <Link to="/privacy">Privacy</Link>
      </footer>
      <ScrollRestoration />
    </div>
  )
}
