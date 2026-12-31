import { openCount, WORD_LENGTH } from '@games/core'

export interface OpenPack {
  version: number
  count: number
  /** Every open answer in number order, joined. Not encoded. */
  answers: string
}

/** The part of a pack that may be played at this moment, or null if it is off or unknown. */
export async function readPack(
  db: D1Database,
  pack: string,
  now: number,
): Promise<OpenPack | null> {
  const row = await db
    .prepare('SELECT version, answers FROM packs WHERE pack = ? AND enabled = 1')
    .bind(pack)
    .first<{ version: number; answers: string }>()
  if (!row) return null
  const count = Math.min(row.answers.length / WORD_LENGTH, openCount(now))
  return { version: row.version, count, answers: row.answers.slice(0, count * WORD_LENGTH) }
}

/**
 * Copies a pack from `puzzles` into its single `packs` row. Run it after every change.
 * A gap in the numbers would shift every later answer, so it makes `answers` null,
 * which the table refuses.
 */
export const REBUILD_PACK = `
INSERT INTO packs (pack, version, answers)
SELECT ?1, unixepoch(),
       CASE WHEN min(no) = 0 AND max(no) = count(*) - 1
            THEN group_concat(answer, '' ORDER BY no) END
FROM puzzles WHERE pack = ?1
ON CONFLICT (pack) DO UPDATE SET version = version + 1, answers = excluded.answers
WHERE answers <> excluded.answers OR excluded.answers IS NULL`

export function rebuildPack(db: D1Database, pack: string): D1PreparedStatement {
  return db.prepare(REBUILD_PACK).bind(pack)
}
