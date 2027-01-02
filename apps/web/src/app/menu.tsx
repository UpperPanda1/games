import { Link, useLocation } from 'react-router'
import { useAccount } from '../lib/account.ts'
import { Dialog } from '../ui/dialog.tsx'
import { GAMES, switchTo, useGame } from './games.ts'
import styles from './menu.module.css'

/** Leads to every part of the site from a game on a phone, where the bars are hidden. */
export function Menu() {
  const account = useAccount()
  const { pathname } = useLocation()
  const { game, at } = useGame()
  const links = [
    ...game.sections,
    { name: 'Settings', to: '/settings' },
    { name: account && !account.ended ? 'Account' : 'Sign in', to: '/account' },
    { name: 'About this site', to: '/about' },
  ]
  return (
    <Dialog
      className={styles.open}
      title="Menu"
      button={
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <title>Menu</title>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      }
    >
      <nav aria-label="Games">
        <ul className={styles.games}>
          {GAMES.map((other) => (
            <li key={other.name}>
              <Link
                className={styles.game}
                to={other === game ? at('/') : switchTo(other, pathname)}
                aria-current={other === game || undefined}
              >
                {other.name}
              </Link>
            </li>
          ))}
          <li>
            <Link className={styles.game} to="/">
              All games
            </Link>
          </li>
        </ul>
      </nav>
      <nav aria-label="Menu">
        <ul className={styles.links}>
          {links.map(({ name, to }) => (
            <li key={to}>
              <Link to={at(to)}>{name}</Link>
            </li>
          ))}
        </ul>
      </nav>
    </Dialog>
  )
}
