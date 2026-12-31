import { randomBelow } from './random.ts'

/** No I, L, O, 0 or 1, so that a code can be read aloud or copied from a screen. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const LENGTH = 6

export function newRoomCode(): string {
  return Array.from({ length: LENGTH }, () => LETTERS[randomBelow(LETTERS.length)]).join('')
}

export function isRoomCode(code: string): boolean {
  return code.length === LENGTH && [...code].every((letter) => LETTERS.includes(letter))
}
