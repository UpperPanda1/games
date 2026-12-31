import { createWordList, type RoomConfig, type RoomWord } from '@games/core'
import accepted from '../../../data/words/accepted.txt?raw'
import easy from '../../../data/words/easy.txt?raw'
import normal from '../../../data/words/normal.txt?raw'
import spicy from '../../../data/words/spicy.txt?raw'
import { readPack } from './packs.ts'

export const acceptedWords = createWordList(accepted)

const LEVELS = { easy, normal: easy + normal, spicy: easy + normal + spicy }

/** Every word a room may draw from. Empty when the past puzzles are switched off. */
export async function wordPool(
  db: D1Database,
  words: RoomConfig['words'],
  now: number,
): Promise<RoomWord[]> {
  if (words !== 'past') {
    return (LEVELS[words].match(/[a-z]{5}/g) ?? []).map((answer) => ({ answer, no: null }))
  }
  const pack = await readPack(db, 'past', now)
  return (pack?.answers.match(/.{5}/g) ?? []).map((answer, no) => ({ answer, no }))
}
