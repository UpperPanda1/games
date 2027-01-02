import styles from './room.module.css'

/** From here on every tile looks like 2048 itself. */
const LAST_COLOR = 11

/** A board by its colors alone. What it holds has to be said beside it. */
export function MiniBoard({ cells }: { cells: readonly number[] }) {
  return (
    <span className={styles.mini} aria-hidden="true">
      {cells.map((level, cell) => (
        <span key={cell} data-level={Math.min(level, LAST_COLOR) || undefined} />
      ))}
    </span>
  )
}
