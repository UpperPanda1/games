import { describe, expect, it } from 'vitest'
import { keyFrom } from '../src/lib/password.ts'

const KNOWN = 'EbeOPu5FHwvbPJS71pou0kwiBeNlJSA0qyAkecNQoXs'

describe('what the browser sends in place of a password', () => {
  it('is the same on every device', async () => {
    // Worked out with Node's own pbkdf2Sync. If this changes, nobody can sign in any more.
    expect(await keyFrom('correct horse', 'ana')).toBe(KNOWN)
    expect(await keyFrom('correct horse', ' ANA ')).toBe(KNOWN)
  })

  it('differs for every name and password', async () => {
    const keys = await Promise.all([
      keyFrom('correct horse', 'ben'),
      keyFrom('correct Horse', 'ana'),
      keyFrom('correct horse ', 'ana'),
    ])
    expect(new Set([KNOWN, ...keys]).size).toBe(4)
  })

  it('does not depend on how a keyboard writes an accent', async () => {
    expect(await keyFrom('cafe\u0301 noir', 'ana')).toBe(await keyFrom('caf\u00e9 noir', 'ana'))
  })
})
