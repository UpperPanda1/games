import { currentAccount } from '../lib/account.ts'

const TOKEN = 'player-token'
const NAME = 'player-name'

let fallback: string | null = null

/** A secret that only the server sees. It gives this browser its seat back after a refresh. */
export function playerToken(): string {
  try {
    const saved = localStorage.getItem(TOKEN)
    if (saved) return saved
    const token = crypto.randomUUID()
    localStorage.setItem(TOKEN, token)
    return token
  } catch {
    // Without storage the seat lasts as long as the page.
    fallback ??= crypto.randomUUID()
    return fallback
  }
}

/** The name used last, or that of the account. */
export function savedName(): string {
  const known = currentAccount()?.name ?? ''
  try {
    return localStorage.getItem(NAME) || known
  } catch {
    return known
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME, name)
  } catch {
    // They will be asked again next time.
  }
}
