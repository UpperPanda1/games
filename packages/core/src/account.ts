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
