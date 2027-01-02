import { type BoardView2048, type PlayerView2048, tileNumber } from '@games/core'
import { points } from '../spoken.ts'
import { MiniBoard } from './mini-board.tsx'
import styles from './room.module.css'
import { stateText } from './words.ts'

interface Props {
  boards: readonly BoardView2048[]
  players: readonly PlayerView2048[]
  you: number
  /** The board that is shown large, for those who watch. */
  chosen?: number | undefined
  onChoose?(seat: number): void
}

/** Everyone else's board, small. Those who watch choose one of them. */
export function Others({ boards, players, you, chosen, onChoose }: Props) {
  const most = Math.max(...boards.map(({ score }) => score))
  return (
    <ul
      className={styles.others}
      aria-label={onChoose ? 'Boards to watch' : 'Other players'}
      // With seven others the row scrolls, and there the arrow keys are for that.
      {...(!onChoose && { tabIndex: 0, 'data-own-keys': true })}
    >
      {boards.map((board) => {
        const player = players.find(({ seat }) => seat === board.seat)
        const name = board.seat === you ? 'You' : (player?.name ?? '')
        const leads = boards.length > 1 && board.score === most && most > 0
        const note =
          stateText(board) || (player?.here === false && 'away') || (leads && 'leads') || ''
        const inside = (
          <>
            <MiniBoard cells={board.cells} />
            <span className={styles.about}>
              <span className={styles.who}>{name}</span>
              <span className={styles.score}>{points(board.score)}</span>
              <span className={styles.small}>{note}</span>
            </span>
            <span className="sr-only">, highest tile {tileNumber(board.top)}</span>
          </>
        )
        return (
          <li key={board.seat}>
            {onChoose ? (
              <button
                type="button"
                className={styles.card}
                aria-pressed={board.seat === chosen}
                onClick={() => onChoose(board.seat)}
              >
                {inside}
              </button>
            ) : (
              <div className={styles.card}>{inside}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
