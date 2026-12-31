export interface Account {
  id: string
  /** For signing in. Never changes. */
  username: string
  /** What others see in a room. Starts as the username, and can change. */
  name: string
}

/** What `GET /api/me` answers. */
export interface Me {
  account: Account | null
  /** Whether the owner has opened accounts. */
  open: boolean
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

/** Letters that look the same in every script, so that nobody can pose as someone else. */
const USERNAME = /^[a-z0-9_-]{3,20}$/

/** The form in which a username is stored and compared. */
export const cleanUsername = (text: string) => text.trim().toLowerCase()

/** What to tell the player, or null if the name can be used. */
export function usernameProblem(text: string): string | null {
  if (USERNAME.test(cleanUsername(text))) return null
  return 'A username has 3 to 20 letters, numbers, - or _'
}

const SHORTEST_PASSWORD = 8
/** The start of every list that is tried. The rest is left to the limits on tries. */
const COMMON = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '11223344',
  '87654321',
  'password',
  'password1',
  'qwertyui',
  'qwertyuiop',
  'qwerty123',
  'iloveyou',
  'abcd1234',
  'letmein1',
])

/** One form for letters that keyboards write in different ways. */
export const cleanPassword = (text: string) => text.normalize('NFKC')

/** What to tell the player, or null if the password will do. */
export function passwordProblem(typed: string, username: string): string | null {
  const password = cleanPassword(typed)
  const letters = [...password]
  if (letters.length < SHORTEST_PASSWORD) {
    return `A password has at least ${SHORTEST_PASSWORD} characters`
  }
  const plain = password.toLowerCase()
  const easy = COMMON.has(plain) || plain === cleanUsername(username) || new Set(letters).size === 1
  return easy ? 'That is too easy to guess' : null
}
