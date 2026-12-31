import type { RoomView } from '@games/core'
import styles from './room.module.css'

export function People({ view }: { view: RoomView }) {
  return (
    <ul className={styles.people}>
      {view.players.map(({ seat, name, here }) => {
        const notes = [
          seat === view.you && 'you',
          seat === view.host && 'host',
          !here && 'connection lost',
        ].filter(Boolean)
        return (
          <li key={seat}>
            <span className={styles.name}>{name}</span>
            <span className={styles.muted}>{notes.join(', ')}</span>
          </li>
        )
      })}
    </ul>
  )
}
