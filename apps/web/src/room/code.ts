import { gameOfCode } from '@games/core'

/** Where the room with this code is played. An unknown code leads to a page that says so. */
export const roomPath = (code: string): string =>
  `${gameOfCode(code) === '2048' ? '/2048' : ''}/r/${encodeURIComponent(code)}`
