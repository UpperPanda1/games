import { expect, it } from 'vitest'
import { gameOfCode, isRoomCode, newRoomCode } from '../src/room-code.ts'

it('tells the game by the length of the code', () => {
  const random = (max: number) => max - 1
  expect(gameOfCode(newRoomCode(random))).toBe('words')
  expect(gameOfCode(newRoomCode(random, '2048'))).toBe('2048')
  expect(isRoomCode('K7MPQ2')).toBe(true)
  expect(isRoomCode('K7MPQ2Z')).toBe(false)
  expect(isRoomCode('K7MPQ2Z', '2048')).toBe(true)
  for (const code of ['', 'K7MPQ', 'K7MPQ0', 'k7mpq2', 'K7MPQ2ZZ'])
    expect(gameOfCode(code)).toBeNull()
})
