import { gameOfCode } from '@games/core'

/**
 * Rooms without a clock that a guest plays in, so that the page Rooms can lead back to them. For
 * an account the server keeps this list.
 */
export interface OpenRoom {
  code: string
  /** What is played, in words. */
  text: string
  at: number
}

const KEY = 'open-rooms'
const KEPT = 7 * 86_400_000
const MOST = 20

export function openRooms(now = Date.now()): OpenRoom[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(saved)) return []
    return saved.filter(
      (room) =>
        typeof room?.code === 'string' &&
        gameOfCode(room.code) === '2048' &&
        typeof room.text === 'string' &&
        typeof room.at === 'number' &&
        room.at > now - KEPT,
    )
  } catch {
    return []
  }
}

const save = (rooms: readonly OpenRoom[]) => {
  try {
    if (rooms.length === 0) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(rooms.slice(0, MOST)))
  } catch {
    // The link still leads back.
  }
}

/** Puts a room at the top of the list. */
export const noteRoom = (code: string, text: string, now = Date.now()): void =>
  save([{ code, text, at: now }, ...openRooms(now).filter((room) => room.code !== code)])

export function dropRoom(code: string): void {
  const rooms = openRooms()
  if (rooms.some((room) => room.code === code)) save(rooms.filter((room) => room.code !== code))
}
