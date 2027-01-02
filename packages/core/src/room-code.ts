/** No I, L, O, 0 or 1, so that a code can be read aloud or copied from a screen. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export type RoomGame = 'words' | '2048'

/** The length says which game a room is for, so a code alone leads to the right place. */
const LENGTHS: Record<RoomGame, number> = { words: 6, 2048: 7 }

/** `random(max)` returns a whole number from 0 to max - 1. */
export function newRoomCode(random: (max: number) => number, game: RoomGame = 'words'): string {
  return Array.from({ length: LENGTHS[game] }, () => LETTERS[random(LETTERS.length)]).join('')
}

/** The game behind a code, or null for something that is none. */
export function gameOfCode(code: string): RoomGame | null {
  if (![...code].every((letter) => LETTERS.includes(letter))) return null
  if (code.length === LENGTHS.words) return 'words'
  return code.length === LENGTHS[2048] ? '2048' : null
}

export const isRoomCode = (code: string, game: RoomGame = 'words'): boolean =>
  gameOfCode(code) === game
