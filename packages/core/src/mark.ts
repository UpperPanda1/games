export type Mark = 'right' | 'near' | 'absent'

/**
 * Two passes, because repeated letters need it: exact matches claim their letters first,
 * then what is left of the answer is handed out from left to right.
 */
export function mark(guess: string, answer: string): Mark[] {
  const marks: Mark[] = Array.from(guess, (letter, i) =>
    letter === answer[i] ? 'right' : 'absent',
  )
  const left = Array.from(answer).filter((_, i) => marks[i] !== 'right')
  marks.forEach((current, i) => {
    if (current === 'right') return
    const found = left.indexOf(guess.charAt(i))
    if (found === -1) return
    marks[i] = 'near'
    left.splice(found, 1)
  })
  return marks
}

const RANK: Record<Mark, number> = { absent: 0, near: 1, right: 2 }

/** The best mark each letter has had, for coloring the keyboard. */
export function keyMarks(guesses: readonly string[], marks: readonly Mark[][]): Map<string, Mark> {
  const keys = new Map<string, Mark>()
  guesses.forEach((guess, row) => {
    marks[row]?.forEach((current, i) => {
      const letter = guess.charAt(i)
      const before = keys.get(letter)
      if (before === undefined || RANK[current] > RANK[before]) keys.set(letter, current)
    })
  })
  return keys
}
