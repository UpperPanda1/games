import { MAX_PLAYERS, MIN_PLAYERS, type RoomView } from '@games/core'
import { useState } from 'react'
import { useCircle } from '../lib/friends.ts'
import controls from '../ui/controls.module.css'
import { People } from './people.tsx'
import styles from './room.module.css'
import { WORD_CHOICES } from './rooms.tsx'
import type { LiveRoom } from './use-room.ts'

interface Props {
  code: string
  view: RoomView
  send: LiveRoom['send']
}

export function Lobby({ code, view, send }: Props) {
  const [copied, setCopied] = useState('')
  const { config, players, host, you } = view
  const circle = useCircle().data
  const seen = circle?.showRooms && circle.friends.length > 0
  const here = players.filter((player) => player.here).length
  const hostName = players.find((player) => player.seat === host)?.name ?? 'the host'
  const link = `${window.location.origin}/r/${code}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied('Copied')
    } catch {
      setCopied(link)
    }
  }

  return (
    <div className={styles.lobby}>
      <section aria-labelledby="invite" className={controls.panel} data-accent="right">
        <h2 id="invite">Invite people</h2>
        <div className={styles.share}>
          <span className="sr-only">{code}</span>
          <span className={styles.code} aria-hidden="true">
            {[...code].map((letter, i) => (
              <span key={i}>{letter}</span>
            ))}
          </span>
          <button type="button" className={controls.button} onClick={copy}>
            Copy link
          </button>
          <span role="status">{copied}</span>
        </div>
        {seen && (
          <p className={styles.hint}>
            {view.locked
              ? 'Your friends see that you are in a room, but cannot join while it is locked.'
              : 'Your friends see this room on their Friends page and can join.'}
          </p>
        )}
      </section>
      <section aria-labelledby="players" className={controls.panel}>
        <h2 id="players">
          Players, {players.length} of {MAX_PLAYERS}
        </h2>
        <People view={view} send={send} />
      </section>
      <section aria-labelledby="settings" className={controls.panel}>
        <h2 id="settings">Game</h2>
        <p>
          {WORD_CHOICES.find((choice) => choice.value === config.words)?.label}, {config.rounds}{' '}
          rounds of {config.seconds / 60} min{config.hard && ', hard mode'}
        </p>
      </section>
      {host === you ? (
        <div className={styles.share}>
          <button
            type="button"
            className={controls.primary}
            disabled={here < MIN_PLAYERS}
            onClick={() => send({ type: 'start' })}
          >
            Start
          </button>
          {here < MIN_PLAYERS && <span className={styles.muted}>Waiting for one more person</span>}
        </div>
      ) : (
        <p className={styles.muted}>Waiting for {hostName} to start</p>
      )}
    </div>
  )
}
