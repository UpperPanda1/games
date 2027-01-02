import {
  type BoardView2048,
  MOST_MINUTES,
  MOVE_LIMITS,
  RACE_TILES,
  ROUNDS_2048,
  type RoomConfig2048,
  roundsOf,
  tileNumber,
} from '@games/core'

export const MODES = [
  { value: 'race', label: 'Race to a tile', note: 'Whoever makes the tile first wins.' },
  { value: 'time', label: 'Best score in time', note: 'Everyone plays until the time is up.' },
  {
    value: 'moves',
    label: 'Same number of moves',
    note: 'The best score with the same number of moves. No clock, so think as long as you like.',
  },
  {
    value: 'long',
    label: 'Long game',
    note: 'No clock. Play on over days, each when it suits them.',
  },
] as const satisfies readonly { value: RoomConfig2048['mode']; label: string; note: string }[]

const options = <T extends number>(values: readonly T[], label: (value: T) => string) =>
  values.map((value) => ({ value, label: label(value) }))

export const TILE_CHOICES = options(RACE_TILES, (level) => String(tileNumber(level)))
export const MOVE_CHOICES = options(MOVE_LIMITS, String)
export const ROUND_CHOICES = options(ROUNDS_2048, String)
export const MINUTE_CHOICES = [1, 2, 3, 5, 10] as const
export const END_CHOICES = [
  { value: 'first', label: 'One player is stuck' },
  { value: 'all', label: 'Everyone is stuck' },
] as const

/** Text from a number field, or null if it is no number of minutes that a room takes. */
export function minutesIn(text: string): number | null {
  const minutes = Number(text)
  return /^\d{1,2}$/.test(text.trim()) && minutes >= 1 && minutes <= MOST_MINUTES ? minutes : null
}

/** What is played, in one line. */
export function configText(config: RoomConfig2048): string {
  const rounds = roundsOf(config) > 1 ? `, ${roundsOf(config)} rounds` : ''
  return goalText(config) + rounds
}

function goalText(config: RoomConfig2048): string {
  switch (config.mode) {
    case 'race':
      return `Race to ${tileNumber(config.tile)}`
    case 'time':
      return `Best score in ${config.minutes} min`
    case 'moves':
      return `Best score with ${config.moves} moves`
    case 'long':
      return `Long game, until ${config.end === 'first' ? 'one player is' : 'everyone is'} stuck`
    default:
      return config satisfies never
  }
}

const STATES: Record<Exclude<BoardView2048['state'], 'open'>, string> = {
  stuck: 'no moves left',
  made: 'made the tile',
  spent: 'done',
  quit: 'gave up',
}

/** What is to say about a board that is done, or nothing. */
export const stateText = ({ state }: Pick<BoardView2048, 'state'>): string =>
  state === 'open' ? '' : STATES[state]
