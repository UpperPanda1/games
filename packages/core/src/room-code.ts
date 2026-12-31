/** No I, L, O, 0 or 1, so that a code can be read aloud or copied from a screen. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const LENGTH = 6

/** `random(max)` returns a whole number from 0 to max - 1. */
export function newRoomCode(random: (max: number) => number): string {
  return Array.from({ length: LENGTH }, () => LETTERS[random(LETTERS.length)]).join('')
}

export function isRoomCode(code: string): boolean {
  return code.length === LENGTH && [...code].every((letter) => LETTERS.includes(letter))
}
