import type { PlayerView, RoomView } from '@games/core'
import { useState } from 'react'
import controls from '../ui/controls.module.css'
import { Initial } from '../ui/initial.tsx'
import styles from './room.module.css'
import type { LiveRoom } from './use-room.ts'

interface Props {
  view: RoomView
  send: LiveRoom['send']
}

/** Everyone in the room. The host can send people away and close the door from here. */
export function People({ view, send }: Props) {
  const { players, you, host, locked } = view
  return (
    <>
      <ul className={styles.people}>
        {players.map((player) => (
          <Person key={player.seat} player={player} view={view} send={send} />
        ))}
      </ul>
      {host === you ? (
        <div className={styles.lock}>
          <button
            type="button"
            className={controls.button}
            aria-pressed={locked}
            onClick={() => send({ type: 'lock', locked: !locked })}
          >
            {locked ? 'Unlock room' : 'Lock room'}
          </button>
          <p className={styles.muted}>
            {locked ? 'Locked. Nobody new can join.' : 'Anyone with the link can join.'}
          </p>
        </div>
      ) : (
        locked && <p className={styles.muted}>The host has locked the room.</p>
      )}
    </>
  )
}

function Person({ player, view, send }: Props & { player: PlayerView }) {
  const [sure, setSure] = useState(false)
  const { seat, name, here } = player
  const notes = [
    seat === view.you && 'you',
    seat === view.host && 'host',
    !here && 'connection lost',
  ].filter(Boolean)
  const removable = view.host === view.you && seat !== view.you
  return (
    <li>
      <Initial name={name} />
      <span className={styles.name}>{name}</span>
      {notes.length > 0 && <span className={styles.muted}>{notes.join(', ')}</span>}
      {removable && !sure && (
        <button
          type="button"
          className={styles.quiet}
          aria-label={`Remove ${name}`}
          onClick={() => setSure(true)}
        >
          Remove
        </button>
      )}
      {removable && sure && (
        <span className={styles.sure}>
          <button
            type="button"
            className={controls.danger}
            onClick={() => send({ type: 'remove', who: seat })}
          >
            Remove for good
          </button>
          <button
            type="button"
            className={controls.button}
            // biome-ignore lint/a11y/noAutofocus: the button that had the focus is gone
            autoFocus
            onClick={() => setSure(false)}
          >
            Keep
          </button>
        </span>
      )}
    </li>
  )
}
