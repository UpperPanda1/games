import type { RoomProblem } from '@games/core'

export function problemText(problem: RoomProblem): string {
  switch (problem.kind) {
    case 'short':
      return 'Not enough letters'
    case 'unknown':
      return 'Not in the word list'
    case 'hard-place':
      return `Hard mode: letter ${problem.place} must be ${problem.letter.toUpperCase()}`
    case 'hard-letter': {
      const letter = problem.letter.toUpperCase()
      return `Hard mode: use ${letter}${problem.count > 1 ? ` ${problem.count} times` : ''}`
    }
    case 'over':
      return 'This game is over'
    case 'late':
      return 'Too late for that guess'
    case 'full':
      return 'Room is full'
    case 'locked':
      return 'This room is locked'
    case 'removed':
      return 'The host has removed you'
    case 'not-now':
      return 'That is not possible right now'
    case 'no-words':
      return 'There are not enough words for this room'
    default:
      return problem satisfies never
  }
}
