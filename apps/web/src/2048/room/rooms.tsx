import type { RoomConfig2048 } from '@games/core'
import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router'
import { FriendRooms } from '../../friends/friend-rooms.tsx'
import { useCircle } from '../../lib/friends.ts'
import { request } from '../../lib/queries.ts'
import { roomPath } from '../../room/code.ts'
import { JoinForm } from '../../room/join-form.tsx'
import { NameField } from '../../room/name-field.tsx'
import { savedName, saveName } from '../../room/player.ts'
import styles from '../../room/rooms.module.css'
import { Choices } from '../../ui/choices.tsx'
import controls from '../../ui/controls.module.css'
import { OpenGames } from './open-games.tsx'
import own from './room.module.css'
import {
  END_CHOICES,
  MINUTE_CHOICES,
  MODES,
  MOVE_CHOICES,
  minutesIn,
  ROUND_CHOICES,
  TILE_CHOICES,
} from './words.ts'

/** Every choice of the form, so that none is lost when the mode changes and changes back. */
const DEFAULTS = {
  mode: 'race' as RoomConfig2048['mode'],
  tile: 11 as (typeof TILE_CHOICES)[number]['value'],
  minutes: '3',
  /** Whether the minutes are typed in and not one of the choices. */
  other: false,
  moves: 200 as (typeof MOVE_CHOICES)[number]['value'],
  end: 'first' as (typeof END_CHOICES)[number]['value'],
  rounds: 1 as (typeof ROUND_CHOICES)[number]['value'],
}

/** The settings of a room, or null while the number of minutes is not one. */
function configOf({ mode, tile, minutes, moves, end, rounds }: typeof DEFAULTS) {
  switch (mode) {
    case 'race':
      return { mode, tile, rounds }
    case 'time': {
      const whole = minutesIn(minutes)
      return whole === null ? null : { mode, minutes: whole, rounds }
    }
    case 'moves':
      return { mode, moves, rounds }
    case 'long':
      return { mode, end }
    default:
      return mode satisfies never
  }
}

export function Rooms2048() {
  const [chosen, setChosen] = useState(DEFAULTS)
  const [name, setName] = useState(savedName)
  const navigate = useNavigate()
  const circle = useCircle({ live: true }).data
  const change = (part: Partial<typeof DEFAULTS>) => setChosen((now) => ({ ...now, ...part }))
  const { mode, minutes, other } = chosen

  const create = useMutation({
    mutationFn: async (config: RoomConfig2048) => {
      const response = await request('/api/rooms/2048', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(config),
      })
      const created: { code: string } = await response.json()
      return created.code
    },
    onSuccess: (code) => navigate(roomPath(code)),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const config: RoomConfig2048 | null = configOf(chosen)
    if (!config) return
    saveName(name.trim())
    create.mutate(config)
  }

  return (
    <main className={styles.page}>
      <title>Rooms for 2048</title>
      <div>
        <h1>Rooms</h1>
        <p className={styles.note}>
          Up to eight people play against each other, each on their own board. Others can watch, and
          join in with the next round.
        </p>
      </div>
      <OpenGames circle={circle} />
      <FriendRooms circle={circle} />
      <JoinForm />
      <form className={`${controls.panel} ${styles.form}`} onSubmit={submit}>
        <h2>New room</h2>
        <NameField value={name} onChange={setName} />
        <div>
          <Choices
            legend="Game"
            name="mode"
            value={mode}
            options={MODES}
            onChange={(next) => change({ mode: next })}
          />
          <p className={styles.note} role="status">
            {MODES.find(({ value }) => value === mode)?.note}
          </p>
        </div>
        {mode === 'race' && (
          <Choices
            legend="Tile"
            name="tile"
            value={chosen.tile}
            options={TILE_CHOICES}
            onChange={(tile) => change({ tile })}
          />
        )}
        {mode === 'time' && (
          <div className={own.minutes}>
            <Choices
              legend="Minutes for each round"
              name="minutes"
              value={other ? 'other' : minutes}
              options={[
                ...MINUTE_CHOICES.map((value) => ({ value: String(value), label: String(value) })),
                { value: 'other', label: 'Other' },
              ]}
              onChange={(value) =>
                change(value === 'other' ? { other: true } : { other: false, minutes: value })
              }
            />
            {other && (
              <div className={styles.field}>
                <label htmlFor="other-minutes">1 to 60 minutes</label>
                <input
                  id="other-minutes"
                  className={controls.input}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={60}
                  step={1}
                  required
                  value={minutes}
                  onChange={(event) => change({ minutes: event.target.value })}
                />
              </div>
            )}
          </div>
        )}
        {mode === 'moves' && (
          <Choices
            legend="Moves for each player"
            name="moves"
            value={chosen.moves}
            options={MOVE_CHOICES}
            onChange={(moves) => change({ moves })}
          />
        )}
        {mode === 'long' ? (
          <div>
            <Choices
              legend="It ends when"
              name="end"
              value={chosen.end}
              options={END_CHOICES}
              onChange={(end) => change({ end })}
            />
            <p className={styles.note} role="status">
              {chosen.end === 'first'
                ? 'The highest score at that moment wins. Best for playing at the same time.'
                : 'Everyone plays to the end, and the highest score wins. Best for playing at different times.'}
            </p>
          </div>
        ) : (
          <Choices
            legend="Rounds"
            name="rounds"
            value={chosen.rounds}
            options={ROUND_CHOICES}
            onChange={(rounds) => change({ rounds })}
          />
        )}
        {mode !== 'time' && (
          <p className={styles.note}>
            You can close the page and come back. The room stays for 7 days after the last visit.
          </p>
        )}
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
