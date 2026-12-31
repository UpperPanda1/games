import { Link } from 'react-router'
import { useAccount } from '../lib/account.ts'
import { Dialog } from '../ui/dialog.tsx'
import styles from './menu.module.css'
import { SECTIONS } from './sections.ts'

/** Leads to every part of the site from a game on a phone, where the bars are hidden. */
export function Menu() {
  const account = useAccount()
  const links = [
    ...SECTIONS,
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
      <nav aria-label="Menu">
        <ul className={styles.links}>
          {links.map(({ name, to }) => (
            <li key={to}>
              <Link to={to}>{name}</Link>
            </li>
          ))}
        </ul>
      </nav>
    </Dialog>
  )
}
