import { readFileSync } from 'node:fs'

export interface PuzzleRow {
  no: number
  day: string
  answer: string
  older: string | null
}

export function readPuzzles(): PuzzleRow[] {
  const text = readFileSync(new URL('../puzzles.csv', import.meta.url), 'utf8')
  return text
    .trimEnd()
    .split('\n')
    .slice(1)
    .map((line) => {
      const [no = '', day = '', answer = '', older = ''] = line.split(',')
      return { no: Number(no), day, answer, older: older || null }
    })
}
