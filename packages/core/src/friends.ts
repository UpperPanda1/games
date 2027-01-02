import type { RoomConfig2048 } from './2048/room.ts'
import type { RoomGame } from './room-code.ts'

const DAY = 86_400_000

/** Friends and open requests of one player, together. */
export const MOST_FRIENDS = 200
/** Finished puzzles before an average or a share of wins has a place. */
export const ENOUGH_GAMES = 10

export interface Tally {
  /** Points of this week. */
  points: number
  played: number
  won: number
  /** All guesses, with 7 for a miss. */
  guesses: number
  /** The most wins in a row. */
  streak: number
  roomsPlayed: number
  roomsWon: number
}

export interface Person {
  username: string
  name: string
}

export interface Friend extends Tally, Person {}

/** A live room that friends are in. */
export interface FriendRoom {
  /** Null while the host lets nobody new in. */
  code: string | null
  game: RoomGame
  players: number
  playing: boolean
  /** Usernames of the friends in it. */
  friends: string[]
}

/** A game of 2048 without a clock that the player can come back to. */
export interface Open2048 {
  code: string
  config: RoomConfig2048
  players: number
  /** Whether it is over, and only the results are left to see. */
  decided: boolean
  /** Names of the others with an account. */
  names: string[]
}

export interface Circle {
  you: Friend
  friends: Friend[]
  /** People who want to be friends. */
  asked: { username: string; name: string }[]
  /** Whom you have asked. Their name is not known until they say yes. */
  waiting: string[]
  /** Whom you have turned down. */
  declined: string[]
  rooms: FriendRoom[]
  /** Games in rooms that wait for you. */
  open: Open2048[]
  /** Whether friends see the room you are in. */
  showRooms: boolean
}

/** What a friend did with one puzzle. */
export interface FriendResult {
  username: string
  name: string
  guesses: string[]
}

export const RANKINGS = ['week', 'average', 'solved', 'rate', 'streak', 'rooms'] as const
export type Ranking = (typeof RANKINGS)[number]

/** The figure that a ranking goes by, or null if there is not enough to go by yet. */
export function figure(board: Ranking, tally: Tally): number | null {
  const { played, won } = tally
  switch (board) {
    case 'week':
      return tally.points
    case 'average':
      return played < ENOUGH_GAMES ? null : tally.guesses / played
    case 'solved':
      return won
    case 'rate':
      return played < ENOUGH_GAMES ? null : (100 * won) / played
    case 'streak':
      return tally.streak
    case 'rooms':
      return tally.roomsWon
    default:
      return board satisfies never
  }
}

export interface Ranked<T> {
  person: T
  value: number | null
  /** Null for someone who has nothing to rank yet. */
  place: number | null
}

/** Best first, and equal figures share a place. Whoever has no figure yet comes last. */
export function rankBy<T extends Person>(
  people: readonly T[],
  figureOf: (person: T) => number | null,
  lowWins = false,
): Ranked<T>[] {
  const rows = people.map((person) => {
    const value = figureOf(person)
    // Nothing done is no first place, even if nobody did more.
    return { person, value, place: null, counts: value !== null && (lowWins || value > 0) }
  })
  rows.sort((a, b) => {
    if (a.counts !== b.counts) return a.counts ? -1 : 1
    const better = a.counts ? (b.value ?? 0) - (a.value ?? 0) : 0
    return (lowWins ? -better : better) || (a.person.username < b.person.username ? -1 : 1)
  })
  let place = 0
  return rows.map(({ person, value, counts }, i) => {
    if (value !== rows[i - 1]?.value) place = i + 1
    return { person, value, place: counts ? place : null }
  })
}

export function rank<T extends Friend>(board: Ranking, people: readonly T[]): Ranked<T>[] {
  return rankBy(people, (person) => figure(board, person), board === 'average')
}

/** The most wins in a row, from the results in order: `1` for a win, `0` for a loss. */
export function bestStreak(marks: string): number {
  return marks.split('0').reduce((best, wins) => Math.max(best, wins.length), 0)
}

/** Only the first puzzles of a day count, so that the week does not go to whoever has most time. */
const COUNTED_IN_A_DAY = 10

/** Points of the week, from its finished puzzles in the order in which the server got them. */
export function weekPoints(games: readonly (readonly [at: number, points: number])[]): number {
  const days = new Map<number, number>()
  let sum = 0
  for (const [at, points] of games) {
    const day = Math.floor(at / DAY)
    const nth = (days.get(day) ?? 0) + 1
    days.set(day, nth)
    if (nth <= COUNTED_IN_A_DAY) sum += points
  }
  return sum
}

/** Monday, 0:00 UTC, before or at this moment. */
export function weekStart(now: number): number {
  // The first of January 1970 was a Thursday.
  return now - ((now + 3 * DAY) % (7 * DAY))
}
