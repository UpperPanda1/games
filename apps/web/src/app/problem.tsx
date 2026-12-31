import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { usePack } from '../lib/queries.ts'
import controls from '../ui/controls.module.css'
import styles from './problem.module.css'

interface Props {
  title: string
  children?: ReactNode
  retry?: () => void
}

/** A whole screen that could not be shown: what happened, and one way on. */
export function Problem({ title, children, retry }: Props) {
  return (
    <main className={styles.problem}>
      <title>{title}</title>
      <h1>{title}</h1>
      {children && <p>{children}</p>}
      {retry ? (
        <button type="button" className={controls.primary} onClick={retry}>
          Try again
        </button>
      ) : (
        <Link className={controls.primary} to="/">
          Go to the archive
        </Link>
      )}
    </main>
  )
}

/** Shown by every screen that needs the puzzles and has none. */
export function PackProblem({ pack }: { pack: ReturnType<typeof usePack> }) {
  return (
    <Problem title="The puzzles did not load" retry={() => pack.refetch()}>
      {pack.error?.message}.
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
