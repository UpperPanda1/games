import { WORD_LENGTH } from '@games/core'

export interface OpenPack {
  version: number
  count: number
  /** Every answer in number order, joined. Not encoded. */
  answers: string
}

/** A pack, or null if it is off or unknown. A day can be played as soon as it is stored. */
export async function readPack(db: D1Database, pack: string): Promise<OpenPack | null> {
  const row = await db
    .prepare('SELECT version, answers FROM packs WHERE pack = ? AND enabled = 1')
    .bind(pack)
    .first<{ version: number; answers: string }>()
  if (!row) return null
  return { ...row, count: row.answers.length / WORD_LENGTH }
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
