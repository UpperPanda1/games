import { type Person, type Ranked, rankBy } from '../friends.ts'
import { GOAL_2048 } from './rules.ts'
import type { Kept2048 } from './sync.ts'

/** A game that counts. */
export type Result2048 = Pick<Kept2048, 'id' | 'score' | 'top' | 'n' | 'at'>

export interface Statistics2048 {
  played: number
  best: number
  top: number
  /** The points of all games together. */
  total: number
  average: number | null
  /** Games with a tile of 2048 or more. */
  reached: number
}

export function statistics2048(games: readonly Result2048[]): Statistics2048 {
  const total = games.reduce((sum, { score }) => sum + score, 0)
  return {
    played: games.length,
    best: games.reduce((best, { score }) => Math.max(best, score), 0),
    top: games.reduce((best, { top }) => Math.max(best, top), 0),
    total,
    average: games.length === 0 ? null : total / games.length,
    reached: games.filter(({ top }) => top >= GOAL_2048).length,
  }
}

export function bestGames2048(games: readonly Result2048[], most: number): Result2048[] {
  return games.toSorted((a, b) => b.score - a.score || a.at - b.at).slice(0, most)
}

/** How many games ended at which highest tile, from the best to the lowest there was. */
export function byHighestTile(games: readonly Result2048[]): { top: number; games: number }[] {
  const tops = games.map(({ top }) => top)
  const most = tops.reduce((a, b) => Math.max(a, b), 0)
  const least = tops.reduce((a, b) => Math.min(a, b), most)
  if (tops.length === 0) return []
  return Array.from({ length: most - least + 1 }, (_, i) => ({
    top: most - i,
    games: tops.filter((top) => top === most - i).length,
  }))
}

/** Games before an average has a place. */
export const ENOUGH_GAMES_2048 = 10

export interface Friend2048 extends Person {
  /** The best score of this week. */
  week: number
  best: number
  top: number
  total: number
  played: number
  /** Games won in rooms. */
  rooms: number
}

/** What the leaderboard is made of. */
export interface Board2048 {
  you: Friend2048
  friends: Friend2048[]
}

export const RANKINGS_2048 = ['week', 'best', 'top', 'average', 'played', 'rooms'] as const
export type Ranking2048 = (typeof RANKINGS_2048)[number]

/** The figure that a ranking goes by, or null if there is not enough to go by yet. */
export function figure2048(by: Ranking2048, person: Omit<Friend2048, keyof Person>): number | null {
  if (by !== 'average') return person[by]
  return person.played < ENOUGH_GAMES_2048 ? null : person.total / person.played
}

/** Best first, and equal figures share a place. */
export function rank2048(by: Ranking2048, people: readonly Friend2048[]): Ranked<Friend2048>[] {
  return rankBy(people, (person) => figure2048(by, person))
}
