import { updates } from '../lib/updates.ts'
import styles from './update-line.module.css'

/** Offers the version of the site that waits on the device. */
export function UpdateLine() {
  return (
    <p className={styles.update}>
      A new version is ready.{' '}
      <button type="button" onClick={() => updates.apply()}>
        Reload
      </button>
    </p>
  )
}
