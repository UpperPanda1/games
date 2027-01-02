import '@fontsource-variable/atkinson-hyperlegible-mono/wght.css'
import { gameOfCode, type RoomEnd, type RoomGame } from '@games/core'
import { type FormEvent, type ReactNode, useState } from 'react'
import { Navigate, useParams } from 'react-router'
import { Problem } from '../app/problem.tsx'
import { updates } from '../lib/updates.ts'
import controls from '../ui/controls.module.css'
import { roomPath } from './code.ts'
import { NameField } from './name-field.tsx'
import { savedName, saveName } from './player.ts'
import formStyles from './rooms.module.css'

interface Props {
  game: RoomGame
  children(code: string, name: string): ReactNode
}

/** The way into a room of any game: a real code, and a name. */
export function RoomEntry({ game, children }: Props) {
  const code = (useParams().code ?? '').toUpperCase()
  const [name, setName] = useState(savedName)
  const [typed, setTyped] = useState('')

  const other = gameOfCode(code)
  if (!other) return <Ended reason="gone" />
  if (other !== game) return <Navigate to={roomPath(code)} replace />
  if (name) return children(code, name)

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
    text: 'The code may be mistyped. A room closes some time after the last person has gone.',
  },
  full: { title: 'Room is full', text: 'Nobody else fits in at the moment.' },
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

/** Why there is no room to see any more. */
export function Ended({ reason }: { reason: RoomEnd }) {
  const { title, text } = ENDINGS[reason]
  const canReturn = reason === 'elsewhere' || reason === 'old' || reason === 'locked'
  return (
    <Problem title={title} {...(canReturn && { retry: () => updates.apply() })}>
      {text}
    </Problem>
  )
}
