import type { PlayerView } from '@games/core'
import { useState } from 'react'
import { useCircle, useFriendChange } from '../lib/friends.ts'
import controls from '../ui/controls.module.css'
import { Initial } from '../ui/initial.tsx'
import styles from './room.module.css'

interface Props {
  /** The part of a view that is about people. Every game has it. */
  view: {
    you: number
    host: number | null
    locked: boolean
    players: (PlayerView & { watching?: boolean; left?: boolean })[]
  }
  send(message: { type: 'lock'; locked: boolean } | { type: 'remove'; who: number }): boolean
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

/** For players with an account who are not friends yet. */
function AddFriend({ username, name }: { username: string; name: string }) {
  const circle = useCircle().data
  const change = useFriendChange()
  if (!circle || circle.friends.some((friend) => friend.username === username)) return null
  if (circle.waiting.includes(username)) return <span className={styles.muted}>Asked</span>
  return (
    <button
      type="button"
      className={styles.quiet}
      aria-label={`Add ${name} as a friend`}
      title={change.error?.message}
      disabled={change.isPending}
      onClick={() => change.mutate({ add: username })}
    >
      {change.isError ? 'Did not work' : 'Add friend'}
    </button>
  )
}

function Person({ player, view, send }: Props & { player: Props['view']['players'][number] }) {
  const [sure, setSure] = useState(false)
  const { seat, name, username, here, away, watching, left } = player
  const notes = [
    seat === view.you && 'you',
    seat === view.host && 'host',
    watching && 'watching',
    left ? 'left' : !here && (away ? 'away' : 'connection lost'),
  ].filter(Boolean)
  const removable = view.host === view.you && seat !== view.you
  return (
    <li>
      <Initial name={name} />
      <span className={styles.name}>{name}</span>
      {notes.length > 0 && <span className={styles.muted}>{notes.join(', ')}</span>}
      {username !== null && seat !== view.you && !sure && (
        <AddFriend username={username} name={name} />
      )}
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
