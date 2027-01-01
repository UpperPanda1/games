import '@fontsource-variable/atkinson-hyperlegible-mono/wght.css'
import { isRoomCode, type RoomEnd, type RoomPhase } from '@games/core'
import { type FormEvent, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Problem } from '../app/problem.tsx'
import { problemText } from '../lib/problem-text.ts'
import { updates } from '../lib/updates.ts'
import controls from '../ui/controls.module.css'
import { Dialog } from '../ui/dialog.tsx'
import { Zoom } from '../ui/zoom.tsx'
import { Seconds } from './clock.tsx'
import { Lobby } from './lobby.tsx'
import { NameField } from './name-field.tsx'
import { People } from './people.tsx'
import { savedName, saveName } from './player.ts'
import { Results } from './results.tsx'
import { Reveal } from './reveal.tsx'
import styles from './room.module.css'
import formStyles from './rooms.module.css'
import { Round } from './round.tsx'
import { useRoom } from './use-room.ts'

export function RoomPage() {
  const code = (useParams().code ?? '').toUpperCase()
  const [name, setName] = useState(savedName)
  const [typed, setTyped] = useState('')

  if (!isRoomCode(code)) return <Ended reason="gone" />
  if (name) return <LiveRoomPage key={code} code={code} name={name} />

  const submit = (event: FormEvent) => {
    event.preventDefault()
    saveName(typed.trim())
    setName(typed.trim())
  }
  return (
    <main className={formStyles.enter}>
      <title>{`Room ${code}`}</title>
      <div>
        <h1>Join room {code}</h1>
        <p className={formStyles.note}>No account needed.</p>
      </div>
      <form className={formStyles.field} onSubmit={submit}>
        <NameField value={typed} onChange={setTyped} />
        <div>
          <button type="submit" className={controls.primary}>
            Join
          </button>
        </div>
      </form>
    </main>
  )
}

const ENDINGS: Record<RoomEnd, { title: string; text: string }> = {
  gone: {
    title: 'This room is closed',
    text: 'The code may be mistyped. A room closes when the last person has left.',
  },
  full: { title: 'Room is full', text: 'Eight people are in it already.' },
  locked: {
    title: 'This room is locked',
    text: 'The host lets nobody new in at the moment. Ask them to unlock it, then try again.',
  },
  removed: {
    title: 'You are not in this room any more',
    text: 'The host has removed you.',
  },
  elsewhere: {
    title: 'Open in another tab',
    text: 'This room is now open in another tab, or on another device with your account.',
  },
  old: { title: 'There is a newer version', text: 'Reload the page to go on playing.' },
  left: { title: 'You left the room', text: 'The link brings you back while the room is open.' },
}

function Ended({ reason }: { reason: RoomEnd }) {
  const { title, text } = ENDINGS[reason]
  const canReturn = reason === 'elsewhere' || reason === 'old' || reason === 'locked'
  return (
    <Problem title={title} {...(canReturn && { retry: () => updates.apply() })}>
      {text}
    </Problem>
  )
}

/** One moment of the game. A message belongs to the moment it was sent in. */
function stageOf(phase: RoomPhase | undefined): string {
  return phase ? `${phase.name} ${'round' in phase ? phase.round : ''}` : ''
}

function LiveRoomPage({ code, name }: { code: string; name: string }) {
  const navigate = useNavigate()
  const [notice, setNotice] = useState({ text: '', count: 0, stage: '' })
  const room = useRoom(code, name, (problem) => {
    // Only a second click on a button that already worked gets this answer.
    if (problem.kind === 'not-now') return
    const stage = stageOf(room.view?.phase)
    setNotice((now) => ({ text: problemText(problem), count: now.count + 1, stage }))
  })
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
    navigate('/rooms')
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
