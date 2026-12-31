import styles from './initial.module.css'

/** The first letter of a name on a tile, so that a list of people is quick to scan. */
export function Initial({ name }: { name: string }) {
  const [first = ''] = name.trim()
  return (
    <span className={styles.initial} aria-hidden="true">
      {first.toUpperCase()}
    </span>
  )
}
