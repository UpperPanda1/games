import { cleanUsername } from '@games/core'

/**
 * How often each guess has to be hashed by a thief of the database. OWASP asks for this many.
 * A new number needs a second way to sign in for everyone who has an account already.
 */
const ROUNDS = 600_000

/**
 * What is sent in place of the password. The slow work is done here, because the server has 10 ms
 * for a request. A fraction of a second on a computer, a little more on an old phone.
 */
export async function keyFrom(password: string, username: string): Promise<string> {
  const bytes = (text: string) => new TextEncoder().encode(text)
  // One form for letters that keyboards write in two ways.
  const typed = bytes(password.normalize('NFKC'))
  // Not the name of the site, which may still change.
  const salt = bytes(`games:${cleanUsername(username)}`)
  const material = await crypto.subtle.importKey('raw', typed, 'PBKDF2', false, ['deriveBits'])
  const key = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS },
    material,
    256,
  )
  return btoa(String.fromCharCode(...new Uint8Array(key)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace('=', '')
}
