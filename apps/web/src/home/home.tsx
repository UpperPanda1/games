import { Link, Navigate, useLocation } from 'react-router'
import { at, GAMES, WORDS } from '../app/games.ts'
import { UpdateLine } from '../app/update-line.tsx'
import { useUpdateReady } from '../lib/updates.ts'
import styles from './home.module.css'

/** The landing page: one big icon for each game. It asks the server for nothing. */
export function Home() {
  const { search } = useLocation()
  const updateReady = useUpdateReady()
  // The calendar was here once, and people have links to its months.
  if (/[?&]m=/.test(search)) return <Navigate to={at(WORDS, `/archive${search}`)} replace />
  return (
    <div className={styles.page}>
      <div role="status">{updateReady && <UpdateLine />}</div>
      <main className={styles.main}>
        <title>Choose a game</title>
        <h1>Choose a game</h1>
        <ul className={styles.games}>
          {GAMES.map((game) => (
            <li key={game.base}>
              <Link className={styles.game} to={at(game, '/')}>
                <span className={styles.icon} data-game={game.icon} aria-hidden="true">
                  {[...game.icon].map((letter, i) => (
                    <span key={i}>{letter}</span>
                  ))}
                </span>
                {game.name}
              </Link>
            </li>
          ))}
        </ul>
      </main>
      <footer className={styles.foot}>
        <Link to={at(WORDS, '/about')}>About this site</Link>{' '}
        <Link to={at(WORDS, '/privacy')}>Privacy</Link>
      </footer>
    </div>
  )
}
