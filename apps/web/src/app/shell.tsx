import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { SITE_NAME } from '../site.ts'
import styles from './shell.module.css'

export function Shell() {
  const { pathname } = useLocation()
  const playing = /^\/(play|r)\//.test(pathname)
  return (
    <div className={playing ? `${styles.shell} ${styles.playing}` : styles.shell}>
      <a className={styles.skip} href="#content">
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
          <NavLink className={styles.link ?? ''} to="/settings">
            Settings
          </NavLink>
        </nav>
      </header>
      <div className={styles.content} id="content" tabIndex={-1}>
        <Outlet />
      </div>
      <footer className={styles.foot}>
        Unofficial, and not linked to The New York Times, which owns the Wordle name.
      </footer>
      <ScrollRestoration />
    </div>
  )
}
