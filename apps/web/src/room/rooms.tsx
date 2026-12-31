import { ROOM_ROUNDS, ROOM_SECONDS, type RoomConfig } from '@games/core'
import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router'
import { FriendRooms } from '../friends/friend-rooms.tsx'
import { useCircle } from '../lib/friends.ts'
import { request } from '../lib/queries.ts'
import { Choices } from '../ui/choices.tsx'
import controls from '../ui/controls.module.css'
import { NameField } from './name-field.tsx'
import { savedName, saveName } from './player.ts'
import styles from './rooms.module.css'

export const WORD_CHOICES = [
  { value: 'past', label: 'Past puzzles' },
  { value: 'easy', label: 'Easy words' },
  { value: 'normal', label: 'Normal words' },
  { value: 'spicy', label: 'Harder words' },
] as const

const DEFAULTS: RoomConfig = { words: 'past', rounds: 5, seconds: 180, hard: false }

export function Rooms() {
  const [config, setConfig] = useState(DEFAULTS)
  const [name, setName] = useState(savedName)
  const [code, setCode] = useState('')
  const navigate = useNavigate()
  const circle = useCircle({ live: true }).data
  const change = (part: Partial<RoomConfig>) => setConfig((now) => ({ ...now, ...part }))

  const create = useMutation({
    mutationFn: async () => {
      const response = await request('/api/rooms', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(config),
      })
      const created: { code: string } = await response.json()
      return created.code
    },
    onSuccess: (created) => navigate(`/r/${created}`),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    saveName(name.trim())
    create.mutate()
  }
  const join = (event: FormEvent) => {
    event.preventDefault()
    // People paste the whole link as often as the code.
    const typed = /([^/]+)\/*$/.exec(code.trim().replace(/[?#].*$/, ''))?.[1]
    if (typed) navigate(`/r/${encodeURIComponent(typed.toUpperCase())}`)
  }

  return (
    <main className={styles.page}>
      <title>Rooms</title>
      <div>
        <h1>Rooms</h1>
        <p className={styles.note}>
          Two to eight people get the same words at the same time. Fewest guesses wins, then speed.
        </p>
      </div>
      <FriendRooms circle={circle} />
      <form className={`${controls.panel} ${styles.join}`} onSubmit={join}>
        <label htmlFor="code">Have a code or a link?</label>
        <div className={styles.line}>
          <input
            id="code"
            className={controls.input}
            value={code}
            placeholder="K7MPQ2"
            autoComplete="off"
            autoCapitalize="characters"
            enterKeyHint="go"
            onChange={(event) => setCode(event.target.value)}
          />
          <button type="submit" className={controls.button}>
            Join
          </button>
        </div>
      </form>
      <form className={`${controls.panel} ${styles.form}`} onSubmit={submit}>
        <h2>New room</h2>
        <NameField value={name} onChange={setName} />
        <Choices
          legend="Words"
          name="words"
          value={config.words}
          options={WORD_CHOICES}
          onChange={(words) => change({ words })}
        />
        <Choices
          legend="Rounds"
          name="rounds"
          value={config.rounds}
          options={ROOM_ROUNDS.map((value) => ({ value, label: String(value) }))}
          onChange={(rounds) => change({ rounds })}
        />
        <Choices
          legend="Time for each round"
          name="seconds"
          value={config.seconds}
          options={ROOM_SECONDS.map((value) => ({ value, label: `${value / 60} min` }))}
          onChange={(seconds) => change({ seconds })}
        />
        <Choices
          legend="Hard mode"
          name="hard"
          value={config.hard ? 'on' : 'off'}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'on', label: 'On' },
          ]}
          onChange={(hard) => change({ hard: hard === 'on' })}
        />
        <div>
          <button type="submit" className={controls.primary} disabled={create.isPending}>
            Create room
          </button>
          <p className={styles.error} role="alert">
            {create.error?.message}
          </p>
        </div>
      </form>
    </main>
  )
}
