import type { RoomView } from '@games/core'
import styles from './room.module.css'

export function Standings({ view }: { view: RoomView }) {
  const nameOf = (seat: number) => view.players.find((p) => p.seat === seat)?.name ?? ''
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th scope="col" className={styles.text}>
            Place
          </th>
          <th scope="col" className={styles.text}>
            Player
          </th>
          <th scope="col">Solved</th>
          <th scope="col">Points</th>
        </tr>
      </thead>
      <tbody>
        {view.table.map(({ seat, place, solved, points }) => (
          <tr key={seat} className={seat === view.you ? styles.you : undefined}>
            <td className={styles.text}>{place}</td>
            <th scope="row" className={styles.text}>
              {nameOf(seat)}
            </th>
            <td>{solved}</td>
            <td>{points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
