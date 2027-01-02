import { type Direction, MOST_MOVES_2048, tileNumber } from '@games/core'
import { useState } from 'react'
import { Menu } from '../app/menu.tsx'
import { useAccount } from '../lib/account.ts'
import { useEnded2048 } from '../lib/games-2048.ts'
import { useSettings } from '../lib/settings.ts'
import { updates, useUpdateReady } from '../lib/updates.ts'
import { Arrow } from '../ui/arrow.tsx'
import controls from '../ui/controls.module.css'
import { Dialog } from '../ui/dialog.tsx'
import { keepFocus } from '../ui/keyboard.tsx'
import { largestStep, Zoom } from '../ui/zoom.tsx'
import { Board2048 } from './board.tsx'
import styles from './play.module.css'
import { useGame2048 } from './use-game.ts'
import { useMoves } from './use-moves.ts'

const WORDS: Record<Direction, string> = { u: 'Up', r: 'Right', d: 'Down', l: 'Left' }
const PAD = [
  ['l', 'left'],
  ['u', 'up'],
  ['d', 'down'],
  ['r', 'right'],
] as const

const points = (score: number) => score.toLocaleString('en')

/** The largest zoom at which nothing scrolls. 184 px are around a board of 460, see --around. */
const largestBeside = (pad: number) => (width: number, height: number) =>
  largestStep((zoom) => 184 + pad + 4.6 * zoom <= height && 32 + 4.6 * zoom <= width)
const LARGEST = { off: largestBeside(0), on: largestBeside(56) }

export function Play2048() {
  // Somebody else has other games.
  return <Game key={useAccount()?.id ?? 'guest'} />
}

function Game() {
  const game = useGame2048()
  const { id, position, step, over } = game
  const ended = useEnded2048()
  const swipe = useMoves(game.move)
  const updateReady = useUpdateReady()
  const largest = LARGEST[useSettings().pad]

  let before = 0
  for (const [other, { score }] of ended) if (other !== id && score > before) before = score
  const best = Math.max(before, position.score)

  return (
    <main className={styles.page}>
      <title>2048</title>
      <h1 className="sr-only">2048</h1>
      <div className={styles.info}>
        <div className={styles.top}>
          <div className={styles.menu}>
            <Menu />
          </div>
          <dl className={styles.scores}>
            <div>
              <dt>Score</dt>
              <dd>{points(position.score)}</dd>
            </div>
            <div>
              <dt>Best</dt>
              <dd>{points(best)}</dd>
            </div>
          </dl>
          <NewGame game={game} />
        </div>
        <div className={styles.line}>
          <p role="status">{lineOf(game, position.score > before && before > 0)}</p>
          {over && (
            <CopyResult score={position.score} top={game.top} moves={position.moves.length} />
          )}
          {/* Also at the end, because the size of the board hangs on it. */}
          <Zoom setting="zoom2048" largest={largest} />
        </div>
      </div>
      <div className={styles.field} {...swipe}>
        <Board2048 cells={position.cells} tiles={game.tiles} />
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, which these are not */}
        <div className={styles.pad} role="group" aria-label="Move">
          {PAD.map(([direction, arrow]) => (
            <button
              key={direction}
              type="button"
              className={controls.button}
              aria-label={WORDS[direction]}
              onPointerDown={keepFocus}
              onClick={() => game.move(direction)}
            >
              <Arrow to={arrow} />
            </button>
          ))}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {step && spokenStep(game)}
      </p>
      <More game={game} updateReady={updateReady && (over || position.moves === '')} />
    </main>
  )
}

type Playing = ReturnType<typeof useGame2048>

/** One line that is always there, so that nothing moves when it changes. */
function lineOf({ notice, over, position, unsaved, reached }: Playing, isBest: boolean): string {
  if (notice) return notice
  if (over) {
    const end =
      position.moves.length >= MOST_MOVES_2048 ? 'The longest game there is' : 'No moves left'
    return isBest ? `${end}. Your best score` : end
  }
  if (unsaved) return 'This browser is not saving your games'
  return reached ? '2048 reached. Keep going' : 'Join equal tiles to reach 2048'
}

function spokenStep({ step, tiles, position }: Playing): string {
  if (!step) return ''
  const made = tiles.filter(({ state }) => state === 'made').map(({ level }) => tileNumber(level))
  const [row, column] = [Math.floor(step.added / 4) + 1, (step.added % 4) + 1]
  return [
    WORDS[position.moves.at(-1) as Direction],
    made.length > 0 && `Made ${made.join(' and ')}`,
    `New ${tileNumber(position.cells[step.added] ?? 0)} in row ${row}, column ${column}`,
    `Score ${position.score}`,
  ]
    .filter(Boolean)
    .join('. ')
}

function NewGame({ game: { matters, over, position, startNew } }: { game: Playing }) {
  if (!matters) {
    return (
      <button
        type="button"
        className={over ? controls.primary : controls.button}
        // Or Enter and Space would begin one more.
        onPointerDown={keepFocus}
        disabled={position.moves === ''}
        onClick={startNew}
      >
        New game
      </button>
    )
  }
  return (
    <Dialog button="New game" className={controls.button} title="Start a new game?">
      <p>This one ends here with {points(position.score)} points, and counts in your statistics.</p>
      {/* A button in such a form closes the sheet it stands in. */}
      <form method="dialog" className={styles.choice}>
        <button type="submit" className={controls.primary} onClick={startNew}>
          Start a new game
        </button>
        <button type="submit" className={controls.button}>
          Keep playing
        </button>
      </form>
    </Dialog>
  )
}

function CopyResult({ score, top, moves }: { score: number; top: number; moves: number }) {
  const [copied, setCopied] = useState('Copy result')
  const copy = async () => {
    const text = `2048: ${points(score)} points, highest tile ${tileNumber(top)}, ${points(moves)} moves`
    try {
      await navigator.clipboard.writeText(`${text}\n${window.location.origin}/2048`)
      setCopied('Copied')
    } catch {
      setCopied('Copying is not allowed here')
    }
  }
  return (
    <button type="button" className={styles.quiet} onPointerDown={keepFocus} onClick={copy}>
      <span role="status">{copied}</span>
    </button>
  )
}

/** Below the board, and mostly empty. */
function More({ game: { other, resume }, updateReady }: { game: Playing; updateReady: boolean }) {
  if (!other && !updateReady) return null
  return (
    <div className={styles.more}>
      {other && (
        <button type="button" className={styles.quiet} onClick={() => resume(other[0])}>
          Go on with your other game, {points(other[1].score)} points
        </button>
      )}
      {updateReady && (
        <button type="button" className={styles.quiet} onClick={() => updates.apply()}>
          Load the new version
        </button>
      )}
    </div>
  )
}
