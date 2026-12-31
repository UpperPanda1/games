import { describe, expect, it } from 'vitest'
import { shareText } from '../src/play/share-text.ts'

describe('shareText', () => {
  it('shows the result without a single letter of the word', () => {
    const text = shareText({
      no: 1062,
      guesses: ['slate', 'crane'],
      answer: 'crane',
      hard: true,
      link: 'https://games.test/play/past/1062',
      palette: 'green',
    })
    expect(text.split('\n').slice(1)).toEqual([
      '⬛⬛🟩⬛🟩',
      '🟩🟩🟩🟩🟩',
      'https://games.test/play/past/1062',
    ])
    expect(text.split('\n')[0]).toMatch(/#1062 2\/6, hard mode$/)
  })

  it('marks a loss with an X', () => {
    const guesses = Array<string>(6).fill('slate')
    expect(
      shareText({ no: 1, guesses, answer: 'crane', hard: false, link: '', palette: 'green' }),
    ).toMatch(/#1 X\/6\n/)
  })

  it('uses the colors that the player sees', () => {
    const game = { no: 1, guesses: ['caret'], answer: 'crane', hard: false, link: '' }
    expect(shareText({ ...game, palette: 'green' })).toContain('\n🟩🟨🟨🟨⬛\n')
    expect(shareText({ ...game, palette: 'blue' })).toContain('\n🟦🟧🟧🟧⬛\n')
  })
})
