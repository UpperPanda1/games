import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { PackState } from '../lib/queries.ts'
import controls from '../ui/controls.module.css'
import { useGame, WORDS } from './games.ts'
import styles from './problem.module.css'

interface Props {
  title: string
  children?: ReactNode
  retry?: () => void
}

/** A whole screen that could not be shown: what happened, and the ways on. */
export function Problem({ title, children, retry }: Props) {
  const { game, path, at } = useGame()
  const start = game === WORDS ? '/archive' : '/'
  return (
    <main className={styles.problem}>
      <title>{title}</title>
      <h1>{title}</h1>
      {children && <p>{children}</p>}
      <div className={styles.ways}>
        {retry && (
          <button type="button" className={controls.primary} onClick={retry}>
            Try again
          </button>
        )}
        {path !== start && (
          <Link className={retry ? controls.button : controls.primary} to={at(start)}>
            {game === WORDS ? 'Go to the archive' : 'Go to the game'}
          </Link>
        )}
      </div>
    </main>
  )
}

/** Shown by every screen that needs the puzzles and has none. */
export function PackProblem({ pack }: { pack: PackState }) {
  return (
    <Problem title="The puzzles did not load" retry={pack.retry}>
      {pack.problem}.
    </Problem>
  )
}

export function NotFound() {
  return <Problem title="There is no such page">The address may be mistyped.</Problem>
}

export function CrashScreen() {
  return (
    <Problem title="This page stopped working" retry={() => window.location.reload()}>
      Your saved games are safe on this device.
    </Problem>
  )
}
