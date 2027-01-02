import type { Open2048, OpenGame2048, tally2048 } from '@games/core'
import { roomConfig2048 } from './messages.ts'

/** Someone is in the room. Should it never say that they have gone, the row goes after this. */
const FORGOTTEN_AFTER = 8 * 86_400_000

/** Writes down who can come back to a game without a clock. Without anyone, nothing stays. */
export async function saveOpenGame(
  db: D1Database,
  code: string,
  game: OpenGame2048 | null,
): Promise<void> {
  const accounts = JSON.stringify(game?.accounts ?? [])
  const gone = db
    .prepare(
      `DELETE FROM open_2048
       WHERE code = ?1 AND user_id NOT IN (SELECT value ->> 'id' FROM json_each(?2))`,
    )
    .bind(code, accounts)
  if (!game) {
    await gone.run()
    return
  }
  const { config, players, decided, until } = game
  await db.batch([
    gone,
    db
      .prepare(
        `INSERT INTO open_2048 (user_id, code, config, players, decided, until, gone)
         SELECT user.id, ?1, ?3, ?4, ?5, ?6, value ->> 'gone'
         FROM json_each(?2) JOIN user ON user.id = value ->> 'id'
         WHERE true
         ON CONFLICT DO UPDATE SET config = excluded.config, players = excluded.players,
           decided = excluded.decided, until = excluded.until, gone = excluded.gone`,
      )
      .bind(
        code,
        accounts,
        JSON.stringify(config),
        players,
        Number(decided),
        until || Date.now() + FORGOTTEN_AFTER,
      ),
  ])
}

/** The games that a player can come back to. Undecided ones come first. */
export const READ_OPEN = `
SELECT code, config, players, decided, (
  SELECT json_group_array(name) FROM open_2048 other JOIN user ON user.id = other.user_id
  WHERE other.code = mine.code AND other.user_id <> ?1 AND other.gone = 0
) AS names
FROM open_2048 mine WHERE user_id = ?1 AND until > ?2 AND gone = 0
ORDER BY decided, until DESC LIMIT 20`

interface Row {
  code: string
  config: string
  players: number
  decided: number
  names: string
}

export const openOf = (rows: readonly unknown[]): Open2048[] =>
  (rows as Row[]).flatMap(({ code, config, players, decided, names }) => {
    // A row can be older than the release, and must not take the whole page down.
    const known = roomConfig2048.safeParse(JSON.parse(config)).data
    if (!known) return []
    return [{ code, config: known, players, decided: decided === 1, names: JSON.parse(names) }]
  })

/** Adds one finished game to the figures of everyone in it. */
export async function saveTally2048(
  db: D1Database,
  rows: ReturnType<typeof tally2048>,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO players_2048 (user_id, rooms_played, rooms_won)
       SELECT user.id, 1, value ->> 'won'
       FROM json_each(?1) JOIN user ON user.id = value ->> 'account'
       WHERE true
       ON CONFLICT DO UPDATE SET rooms_played = rooms_played + 1,
         rooms_won = rooms_won + excluded.rooms_won`,
    )
    .bind(JSON.stringify(rows))
    .run()
}
