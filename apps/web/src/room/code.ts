import { gameOfCode } from '@games/core'
import { at, GAME_2048, WORDS } from '../app/games.ts'

/** Where the room with this code is played. An unknown code leads to a page that says so. */
export const roomPath = (code: string): string =>
  at(gameOfCode(code) === '2048' ? GAME_2048 : WORDS, `/r/${encodeURIComponent(code)}`)
