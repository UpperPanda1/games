import {
  type ClientMessage,
  ROOM_PROTOCOL,
  type RoomPhase,
  type RoomProblem,
  type RoomView,
} from '@games/core'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { at, WORDS } from '../app/games.ts'
import { problemText } from '../lib/problem-text.ts'
import { Dialog } from '../ui/dialog.tsx'
import { Zoom } from '../ui/zoom.tsx'
import { Seconds } from './clock.tsx'
import { Ended, RoomEntry } from './entry.tsx'
import { Lobby } from './lobby.tsx'
import { People } from './people.tsx'
import { Results } from './results.tsx'
import { Reveal } from './reveal.tsx'
import styles from './room.module.css'
import { Round } from './round.tsx'
import { useRoom } from './use-room.ts'

export function RoomPage() {
  return (
    <RoomEntry game="words">
      {(code, name) => <LiveRoomPage key={code} code={code} name={name} />}
    </RoomEntry>
  )
}

/** One moment of the game. A message belongs to the moment it was sent in. */
function stageOf(phase: RoomPhase | undefined): string {
  return phase ? `${phase.name} ${'round' in phase ? phase.round : ''}` : ''
}

function LiveRoomPage({ code, name }: { code: string; name: string }) {
  const navigate = useNavigate()
  const [notice, setNotice] = useState({ text: '', count: 0, stage: '' })
  const room = useRoom<RoomView, ClientMessage, RoomProblem>(
    code,
    name,
    ROOM_PROTOCOL,
    (problem) => {
      // Only a second click on a button that already worked gets this answer.
      if (problem.kind === 'not-now') return
      const stage = stageOf(room.view?.phase)
      setNotice((now) => ({ text: problemText(problem), count: now.count + 1, stage }))
    },
  )
  const { view, offset, lost, ended, send } = room

  if (ended && ended !== 'left') return <Ended reason={ended} />
  if (!view) {
    return (
      <main className={styles.wait}>
        <title>{`Room ${code}`}</title>
        <p>{lost ? 'No connection. Trying again' : 'Opening the room'}</p>
      </main>
    )
  }

  const { phase } = view
  const leave = () => {
    send({ type: 'leave' })
    navigate(at(WORDS, '/rooms'))
  }
  const round = 'round' in phase ? `, round ${phase.round + 1} of ${view.config.rounds}` : ''
  return (
    <main className={styles.page}>
      <title>{`Room ${code}`}</title>
      {lost && (
        <p className={styles.lost} role="alert">
          Connection lost. Your board is safe, trying again.
        </p>
      )}
      <div className={styles.top}>
        <h1>
          Room {code}
          <span className={styles.muted}>{round}</span>
        </h1>
        <div className={styles.ways}>
          {phase.name === 'playing' && <Zoom />}
          {/* In the lobby the same list is on the page. */}
          {phase.name !== 'lobby' && (
            <Dialog button="Players" className={styles.quiet} title={`Players in room ${code}`}>
              <People view={view} send={send} />
            </Dialog>
          )}
          <button type="button" className={styles.quiet} onClick={leave}>
            Leave
          </button>
        </div>
      </div>
      {phase.name === 'lobby' && <Lobby code={code} view={view} send={send} />}
      {phase.name === 'countdown' && (
        <div className={styles.wait} role="status">
          <p>First word in</p>
          <strong>
            <Seconds until={phase.until} offset={offset} />
          </strong>
        </div>
      )}
      {phase.name === 'playing' && (
        <Round
          key={phase.round}
          view={view}
          phase={phase}
          offset={offset}
          lost={lost}
          send={send}
          notice={notice}
        />
      )}
      {phase.name === 'reveal' && (
        <Reveal view={view} until={phase.until} offset={offset} send={send} />
      )}
      {phase.name === 'results' && <Results view={view} cutShort={phase.cutShort} send={send} />}
      {phase.name !== 'playing' && (
        <p className={styles.notice} role="status">
          {notice.stage === stageOf(phase) && notice.text}
        </p>
      )}
    </main>
  )
}
