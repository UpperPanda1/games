import { mkdirSync, writeFileSync } from 'node:fs'
import { REBUILD_PACK } from '../../apps/api/src/packs.ts'
import { readPuzzles } from './puzzles.ts'

/** Writes SQL that loads every puzzle, for `wrangler d1 execute`. Safe to run again. */
const ROWS_PER_STATEMENT = 500

const text = (value: string | null) => (value === null ? 'NULL' : `'${value}'`)
const rows = readPuzzles().map(
  ({ no, day, answer, older }) => `('past',${no},${text(day)},${text(answer)},${text(older)})`,
)

const statements: string[] = []
for (let i = 0; i < rows.length; i += ROWS_PER_STATEMENT) {
  statements.push(
    `INSERT INTO puzzles (pack, no, day, answer, older_answer) VALUES
${rows.slice(i, i + ROWS_PER_STATEMENT).join(',\n')}
ON CONFLICT (pack, no) DO UPDATE SET answer = excluded.answer, older_answer = excluded.older_answer
WHERE answer <> excluded.answer OR older_answer IS NOT excluded.older_answer;`,
  )
}
statements.push(`${REBUILD_PACK.replaceAll('?1', "'past'")};`)

const folder = new URL('../../.wrangler/', import.meta.url)
mkdirSync(folder, { recursive: true })
writeFileSync(new URL('seed.sql', folder), statements.join('\n'))
console.log(`Wrote ${rows.length} puzzles`)
