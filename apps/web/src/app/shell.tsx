import type { MouseEvent } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { useAccount } from '../lib/account.ts'
import { updates, useUpdateReady } from '../lib/updates.ts'
import { SITE_NAME } from '../site.ts'
import styles from './shell.module.css'

/** Without the browser's own jump, which would add an entry that the router cannot go back over. */
function skip(event: MouseEvent) {
  event.preventDefault()
  document.getElementById('content')?.focus()
}

export function Shell() {
  const { pathname } = useLocation()
  const account = useAccount()
  const updateReady = useUpdateReady()
  const playing = /^\/(play|r)\//.test(pathname)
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
          {/* NavLink sets aria-current, which also carries the visible underline. */}
          <NavLink className={styles.link ?? ''} to="/" end>
            Archive
          </NavLink>{' '}
          <NavLink className={styles.link ?? ''} to="/rooms">
            Rooms
          </NavLink>{' '}
          <NavLink className={styles.link ?? ''} to="/stats">
            Stats
          </NavLink>{' '}
          <NavLink className={styles.link ?? ''} to="/settings">
            Settings
          </NavLink>
        </nav>
        <NavLink className={`${styles.link} ${styles.account}`} to="/account">
          {account && !account.ended ? 'Account' : 'Sign in'}
        </NavLink>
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
