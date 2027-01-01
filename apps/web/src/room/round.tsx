import {
  type BoardView,
  keyMarks,
  MAX_GUESSES,
  type RoomPhase,
  type RoomView,
  WORD_LENGTH,
} from '@games/core'
import { useEffect, useEffectEvent, useRef } from 'react'
import { problemText } from '../lib/problem-text.ts'
import { Board, spokenGuess } from '../ui/board.tsx'
import controls from '../ui/controls.module.css'
import { Keyboard } from '../ui/keyboard.tsx'
import { useGuessEntry } from '../ui/use-guess-entry.ts'
import { Zoom } from '../ui/zoom.tsx'
import { Clock } from './clock.tsx'
import styles from './room.module.css'
import type { LiveRoom } from './use-room.ts'

interface Props {
  view: RoomView
  phase: Extract<RoomPhase, { name: 'playing' }>
  offset: number
  lost: boolean
  send: LiveRoom['send']
  /** The room's last refusal. `count` grows with each one. */
  notice: { text: string; count: number }
}

export function Round({ view, phase, offset, lost, send, notice }: Props) {
  return (
    <div className={styles.round}>
      <div className={styles.status}>
        <Clock className={styles.clock} until={phase.until} offset={offset} />
        {view.config.hard && <p className={styles.muted}>Hard mode</p>}
        <Zoom />
      </div>
      <ul className={styles.others} aria-label="Other players">
        {view.others.map((board) => (
          <Other
            key={board.seat}
            board={board}
            player={view.players.find((p) => p.seat === board.seat)}
          />
        ))}
      </ul>
      {view.board ? (
        <OwnBoard
          view={view}
          board={view.board}
          round={phase.round}
          lost={lost}
          send={send}
          notice={notice}
        />
      ) : (
        <div className={`${styles.wait} ${styles.watch}`}>
          <p>A round is under way. You play from the next one.</p>
        </div>
      )}
    </div>
  )
}

const PIPS = Array.from({ length: MAX_GUESSES }, (_, i) => i)

function Other({
  board,
  player,
}: {
  board: BoardView
  player: RoomView['players'][number] | undefined
}) {
  const used = `${board.count} of ${MAX_GUESSES} guesses${board.done ? ', finished' : ''}`
  return (
    <li className={styles.other}>
      <p>{player?.name}</p>
      {board.marks && board.count > 0 ? (
        <div className={styles.colors} aria-hidden="true">
          {board.marks.flat().map((mark, i) => (
            <span key={i} className={styles[mark]} />
          ))}
        </div>
      ) : (
        <div className={styles.pips} aria-hidden="true">
          {PIPS.map((i) => (
            <span key={i} className={styles.pip} data-used={i < board.count || undefined} />
          ))}
        </div>
      )}
      <p className={styles.muted}>
        {player?.here === false ? 'connection lost' : board.done ? 'finished' : '\u00a0'}
      </p>
      <span className="sr-only">{used}</span>
    </li>
  )
}

interface OwnProps {
  view: RoomView
  board: BoardView
  round: number
  lost: boolean
  send: LiveRoom['send']
  notice: Props['notice']
}

function OwnBoard({ view, board, round, lost, send, notice }: OwnProps) {
  const guesses = board.guesses ?? []
  const marks = board.marks ?? []

  const submit = (word: string) => {
    if (word.length < WORD_LENGTH) return problemText({ kind: 'short' })
    // Only the room can judge the rest, because its word may be missing from the word list.
    const sent = send({ type: 'guess', round, index: guesses.length, word })
    return sent ? null : 'No connection. Your word is still here'
  }

  const entry = useGuessEntry({ count: guesses.length, open: !board.done, lost, submit })
  const settled = entry.shown === guesses.length

  const { refuse } = entry
  const showRefusal = useEffectEvent(() => refuse(notice.text))
  const seen = useRef(notice.count)
  useEffect(() => {
    if (notice.count === seen.current) return
    seen.current = notice.count
    showRefusal()
  }, [notice.count])

  const last = guesses[entry.shown - 1]
  const lastMarks = marks[entry.shown - 1]
  const waiting = view.others.some((other) => !other.done)
  const solved = lastMarks?.every((mark) => mark === 'right') ?? false

  return (
    <div className={`${styles.play} ${controls.fit}`}>
      <div className={controls.game}>
        <Board
          guesses={guesses}
          marks={marks}
          typed={entry.typed}
          revealing={entry.revealing}
          refusals={entry.refusals}
        />
        <p className={controls.message} role="status">
          {entry.notice}
        </p>
        <p className="sr-only" aria-live="polite">
          {last && lastMarks && `Guess ${entry.shown}: ${spokenGuess(last, lastMarks)}`}
        </p>
      </div>
      {board.done && settled ? (
        <div className={styles.done} role="status">
          <h2>{solved ? `Solved in ${guesses.length}` : 'Out of guesses'}</h2>
          {waiting && <p>The word appears when everyone has finished</p>}
        </div>
      ) : (
        <Keyboard marks={keyMarks(guesses, marks.slice(0, entry.shown))} onKey={entry.press} />
      )}
    </div>
  )
}
