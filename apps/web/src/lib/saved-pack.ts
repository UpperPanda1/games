import { decodePack, type Pack } from '@games/core'
import { PAST } from '../site.ts'

/** The puzzles as the server sent them, with the time in front: "1798691168000 huzay…". */
const KEY = `pack:${PAST}`

export interface SavedPack {
  pack: Pack
  savedAt: number
}

export function loadPack(): SavedPack | undefined {
  try {
    const [time = '', body = ''] = localStorage.getItem(KEY)?.split(' ') ?? []
    if (!body) return undefined
    const savedAt = Number(time) || 0
    // A clock that was set ahead must not stop the site from asking for new days.
    return { pack: decodePack(body), savedAt: savedAt > Date.now() ? 0 : savedAt }
  } catch {
    return undefined
  }
}

export function savePack(body: string): void {
  try {
    localStorage.setItem(KEY, `${Date.now()} ${body}`)
  } catch {
    // No room or no permission. The site then needs a network at the next visit.
  }
}

export function erasePack(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing could have been saved either.
  }
}
