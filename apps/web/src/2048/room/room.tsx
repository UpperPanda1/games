import {
  type ClientMessage2048,
  isPatient,
  MAX_PLAYERS,
  ROOM_PROTOCOL_2048,
  type RoomEnd,
  type RoomProblem2048,
  type RoomView2048,
  roundsOf,
} from '@games/core'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAccount } from '../../lib/account.ts'
import { dropRoom, noteRoom } from '../../lib/open-rooms.ts'
import { problemText } from '../../lib/problem-text.ts'
import { useSettings } from '../../lib/settings.ts'
import { Seconds } from '../../room/clock.tsx'
import { Ended, RoomEntry } from '../../room/entry.tsx'
import { CopyLink, Invite } from '../../room/invite.tsx'
import { People } from '../../room/people.tsx'
import shared from '../../room/room.module.css'
import { useRoom } from '../../room/use-room.ts'
import controls from '../../ui/controls.module.css'
import { Dialog } from '../../ui/dialog.tsx'
import { largestStep, Zoom } from '../../ui/zoom.tsx'
import styles from './room.module.css'
import { Round } from './round.tsx'
import { RoundEnd } from './round-end.tsx'
import { configText } from './words.ts'

export function Room2048Page() {
  return (
    <RoomEntry game="2048">
      {(code, name) => <LiveRoom2048 key={code} code={code} name={name} />}
    </RoomEntry>
  )
}

/** As --around, --pad and the column beside the board in room.module.css. */
const largestBeside = (pad: number) => (width: number, height: number) =>
  largestStep((zoom) => 124 + pad + 4.6 * zoom <= height && 280 + 4.6 * zoom <= width)
const LARGEST = { off: largestBeside(0), on: largestBeside(56) }

function LiveRoom2048({ code, name }: { code: string; name: string }) {
  const navigate = useNavigate()
  const { pad } = useSettings()
  const [leaving, setLeaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [refusals, setRefusals] = useState(0)
  const room = useRoom<RoomView2048, ClientMessage2048, RoomProblem2048>(
    code,
    name,
    ROOM_PROTOCOL_2048,
    (problem) => {
      // Moves that the room could not use. The board settles that, and there is nothing to say.
      if (problem.kind === 'behind' || problem.kind === 'late') setRefusals((n) => n + 1)
      // Only a second click on a button that already worked gets this answer.
      else if (problem.kind !== 'not-now') setNotice(problemText(problem))
    },
  )
  const { view, offset, lost, ended, send } = room
  useNoted(code, view, ended)

  // Whoever presses "Leave" is on the way to another page.
  if (ended && !leaving) return <Ended reason={ended} />
  if (!view) {
    return (
      <main className={shared.wait}>
        <title>{`Room ${code}`}</title>
        <p>{lost ? 'No connection. Trying again' : 'Opening the room'}</p>
      </main>
    )
  }

  const { phase, config } = view
  const leave = () => {
    setLeaving(true)
    send({ type: 'leave' })
    dropRoom(code)
    navigate('/2048/rooms')
  }
  const live = phase.name === 'playing' || phase.name === 'closing'
  const rounds = roundsOf(config)
  const patient = isPatient(config)
  const open = live && view.board?.state === 'open'
  const plays = view.board !== null || view.table.some(({ seat }) => seat === view.you)
  // Also with a board that is done, because the game and its results are still to come.
  const asks = open || (patient && plays && (live || phase.name === 'reveal'))
  const round = 'round' in phase && rounds > 1 ? `, round ${phase.round + 1} of ${rounds}` : ''
  return (
    <main className={live ? styles.playing : shared.page}>
      <title>{`Room ${code}`}</title>
      {lost && (
        <p className={shared.lost} role="alert">
          Connection lost. Trying again.
        </p>
      )}
      <div className={shared.top}>
        <h1>
          Room {code}
          <span className={shared.muted}>{round}</span>
        </h1>
        <div className={shared.ways}>
          {live && <Zoom setting="zoom2048" largest={LARGEST[pad]} />}
          {/* In the lobby the same list is on the page. */}
          {phase.name !== 'lobby' && (
            <Dialog button="Players" className={shared.quiet} title={`Players in room ${code}`}>
              <Everyone view={view} send={send} />
              <div className={shared.lock}>
                <CopyLink code={code} />
              </div>
              <p className={shared.hint}>{configText(config)}</p>
            </Dialog>
          )}
          {asks ? (
            <LeaveGame patient={patient} open={open} onLeave={leave} />
          ) : (
            <button type="button" className={shared.quiet} onClick={leave}>
              Leave
            </button>
          )}
        </div>
      </div>
      {phase.name === 'lobby' && <Lobby2048 code={code} view={view} send={send} />}
      {phase.name === 'countdown' && (
        <div className={shared.wait} role="status">
          <p>{configText(config)}</p>
          <strong>
            <Seconds until={phase.until} offset={offset} />
          </strong>
        </div>
      )}
      {live && (
        <Round
          key={phase.round}
          view={view}
          phase={phase}
          offset={offset}
          lost={lost}
          refusals={refusals}
          send={send}
        />
      )}
      {(phase.name === 'reveal' || phase.name === 'results') && (
        <RoundEnd view={view} phase={phase} offset={offset} send={send} />
      )}
      {!live && (
        <p className={shared.notice} role="status">
          {notice}
        </p>
      )}
    </main>
  )
}

/** Keeps the list of a guest's open games. The server does it for accounts. */
function useNoted(code: string, view: RoomView2048 | null, ended: RoomEnd | null) {
  const guest = useAccount() === null
  const open =
    view !== null &&
    isPatient(view.config) &&
    view.phase.name !== 'lobby' &&
    view.phase.name !== 'results' &&
    (view.board !== null || view.table.some(({ seat }) => seat === view.you))
  const text = view ? configText(view.config) : ''
  // Another tab, a newer version or a locked door say nothing about the game itself.
  const gone = ended === 'gone' || ended === 'removed' || ended === 'left'
  const known = gone || (view !== null && ended === null)
  useEffect(() => {
    if (!known) return
    if (open && guest && !gone) noteRoom(code, text)
    else dropRoom(code)
  }, [known, gone, open, guest, code, text])
}

/** In the middle of a game it takes a second look, because a board that was given up is over. */
interface LeaveProps {
  patient: boolean
  /** Whether the own board can still be played. */
  open: boolean
  onLeave(): void
}

function LeaveGame({ patient, open, onLeave }: LeaveProps) {
  const navigate = useNavigate()
  return (
    <Dialog button="Leave" className={shared.quiet} title="Leave the game?">
      <p>
        {patient
          ? `${open ? 'Your board stays as it is' : 'The others play on'}, and the page Rooms leads back here. The room is kept for 7 days after the last visit.`
          : 'Your board ends as it stands and cannot win any more.'}
      </p>
      <form method="dialog" className={styles.choice}>
        {patient && (
          <button
            type="submit"
            className={controls.primary}
            onClick={() => navigate('/2048/rooms')}
          >
            Come back later
          </button>
        )}
        <button type="submit" className={controls.danger} onClick={onLeave}>
          {patient ? (open ? 'Give up' : 'Leave for good') : 'Leave the game'}
        </button>
        {!patient && (
          <button type="submit" className={controls.button}>
            Keep playing
          </button>
        )}
      </form>
      {patient && (
        <p className={shared.hint}>
          {open
            ? 'Giving up ends your board. It cannot win any more.'
            : 'Leaving for good takes the game off your list.'}
        </p>
      )}
    </Dialog>
  )
}

interface PartProps {
  view: RoomView2048
  send(message: ClientMessage2048): boolean
}

/** The list of people, and the choice to play or to watch. */
function Everyone({ view, send }: PartProps) {
  const me = view.players.find(({ seat }) => seat === view.you)
  return (
    <>
      <People view={view} send={send} />
      {me && (
        <div className={shared.lock}>
          <button
            type="button"
            className={controls.button}
            aria-pressed={me.watching}
            disabled={me.watching && view.full}
            onClick={() => send({ type: 'watch', on: !me.watching })}
          >
            {me.watching ? 'Play along' : 'Only watch'}
          </button>
          <p className={shared.muted}>
            {me.watching
              ? view.full
                ? 'You watch. All eight places are taken.'
                : 'You watch. Playing starts with the next round.'
              : 'You play in every new round.'}
          </p>
        </div>
      )}
    </>
  )
}

function Lobby2048({ code, view, send }: PartProps & { code: string }) {
  const { config, players, host, you, enough } = view
  const hostName = players.find((player) => player.seat === host)?.name ?? 'the host'
  const playing = players.filter(({ watching, left }) => !watching && !left).length
  return (
    <div className={shared.lobby}>
      <Invite code={code} locked={view.locked} />
      <section aria-labelledby="players" className={controls.panel}>
        <h2 id="players">
          Players, {playing} of {MAX_PLAYERS}
        </h2>
        <Everyone view={view} send={send} />
      </section>
      <section aria-labelledby="settings" className={controls.panel}>
        <h2 id="settings">Game</h2>
        <p>{configText(config)}</p>
        <p className={shared.hint}>
          {isPatient(config)
            ? 'No clock. Everyone can leave the page and come back for 7 days after the last visit.'
            : 'Anyone who comes later can watch, and play from the next round.'}
        </p>
      </section>
      {host === you ? (
        <div className={shared.share}>
          <button
            type="button"
            className={controls.primary}
            disabled={!enough}
            onClick={() => send({ type: 'start' })}
          >
            Start
          </button>
          {!enough && <span className={shared.muted}>Waiting for one more player</span>}
        </div>
      ) : (
        <p className={shared.muted}>Waiting for {hostName} to start</p>
      )}
    </div>
  )
}
