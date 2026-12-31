export interface Account {
  id: string
  name: string
  email: string
}

/** What `GET /api/me` answers. */
export interface Me {
  account: Account | null
  /** The ways to sign in that the owner has set up. */
  ways: { google: boolean; email: boolean }
  /** The public key of the check for robots, or null while it is off. */
  human: string | null
}

export const LONGEST_NAME = 20

/** Without invisible letters, which could hide or reorder text, and short enough for all screens. */
export function cleanName(name: string): string {
  const visible = name.replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim()
  let short = ''
  for (const letter of visible) {
    if (short.length + letter.length > LONGEST_NAME) break
    short += letter
  }
  return short.trim()
}
