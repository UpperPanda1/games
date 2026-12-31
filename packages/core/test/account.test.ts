import { describe, expect, it } from 'vitest'
import { cleanUsername, passwordProblem, usernameProblem } from '../src/index.ts'

describe('a username', () => {
  it.each(['ana', 'Ana_Lovelace-1', '007', 'a'.repeat(20)])('can be %s', (name) => {
    expect(usernameProblem(name)).toBeNull()
  })

  it.each(['', 'an', 'a'.repeat(21), 'ana b', 'ana@example.test', 'аna', 'ana.b', 'ana\u200b'])(
    'cannot be %j',
    (name) => {
      expect(usernameProblem(name)).toMatch(/^A username has 3 to 20/)
    },
  )

  it('is the same in any case, and with a space that a phone added', () => {
    expect(cleanUsername(' Ana_B ')).toBe('ana_b')
    expect(usernameProblem(' Ana_B ')).toBeNull()
  })
})

describe('a password', () => {
  it.each(['correct horse', '12345679', 'пароль мой', '🦊🐻🦊🐻🦊🐻🦊🐻'])(
    'can be %s',
    (password) => {
      expect(passwordProblem(password, 'ana')).toBeNull()
    },
  )

  it('has at least eight characters, as a person counts them', () => {
    expect(passwordProblem('1234567', 'ana')).toBe('A password has at least 8 characters')
    expect(passwordProblem('🦊🦊🦊🦊', 'ana')).toBe('A password has at least 8 characters')
  })

  it('is judged in the form that the key is made from', () => {
    expect(passwordProblem('１２３４５６７８', 'ana')).toBe('That is too easy to guess')
    expect(passwordProblem('e\u0301e\u0301a\u0301a\u0301', 'ana')).toMatch(/at least 8/)
  })

  it('is not what everyone tries first', () => {
    for (const password of ['analovelace', 'AnaLovelace', 'aaaaaaaaaa', 'password', '12345678']) {
      expect(passwordProblem(password, ' AnaLovelace ')).toBe('That is too easy to guess')
    }
  })
})
