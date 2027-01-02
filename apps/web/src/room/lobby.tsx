import { type ClientMessage, MAX_PLAYERS, MIN_PLAYERS, type RoomView } from '@games/core'
import controls from '../ui/controls.module.css'
import { Invite } from './invite.tsx'
import { People } from './people.tsx'
import styles from './room.module.css'
import { WORD_CHOICES } from './rooms.tsx'

interface Props {
  code: string
  view: RoomView
  send(message: ClientMessage): boolean
}

export function Lobby({ code, view, send }: Props) {
  const { config, players, host, you } = view
  const here = players.filter((player) => player.here).length
  const hostName = players.find((player) => player.seat === host)?.name ?? 'the host'

  return (
    <div className={styles.lobby}>
      <Invite code={code} locked={view.locked} />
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
