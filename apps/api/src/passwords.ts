/**
 * What the browser sends in place of a password, see `apps/web/src/lib/password.ts`. The slow
 * part, which makes guessing expensive for a thief of the database, has happened there: 10 ms of
 * processor time a request leave no room for it here. This part makes sure that the database
 * alone lets nobody in: it holds only a salted hash of what a browser has to send.
 */
const algorithm = { name: 'HMAC', hash: 'SHA-256' }
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const decode = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))

/** The salt is the key, because HMAC then compares without telling by its time how close it was. */
const importSalt = (salt: Uint8Array) =>
  crypto.subtle.importKey('raw', salt, algorithm, false, ['sign', 'verify'])

export async function hashKey(key: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const data = new TextEncoder().encode(key)
  const hash = await crypto.subtle.sign('HMAC', await importSalt(salt), data)
  // The name comes first, so that another way can follow without breaking what is stored.
  return ['v1', encode(salt), encode(new Uint8Array(hash))].join('$')
}

export async function fitsHash(key: string, stored: string): Promise<boolean> {
  const [version, salt = '', hash = ''] = stored.split('$')
  if (version !== 'v1') return false
  const data = new TextEncoder().encode(key)
  return crypto.subtle.verify('HMAC', await importSalt(decode(salt)), decode(hash), data)
}
