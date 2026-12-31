import type { Presence, tally } from '@games/core'

/** A row that nobody took away, because the room or the database had a bad moment. */
const FORGOTTEN_AFTER = 6 * 3_600_000

/** Writes down who is in a room, for their friends. Without any account in it, nothing stays. */
export async function savePresence(
  db: D1Database,
  code: string,
  { accounts, players, locked, playing }: Presence,
): Promise<void> {
  if (accounts.length === 0) {
    await db.prepare('DELETE FROM rooms WHERE code = ?').bind(code).run()
    return
  }
  const list = JSON.stringify(accounts)
  await db.batch([
    db
      .prepare(
        `INSERT INTO rooms (code, players, locked, playing, changed_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT DO UPDATE SET players = excluded.players, locked = excluded.locked,
           playing = excluded.playing, changed_at = excluded.changed_at`,
      )
      .bind(code, players, Number(locked), Number(playing), Date.now()),
    db
      .prepare(
        `DELETE FROM room_players
         WHERE code = ?1 AND user_id NOT IN (SELECT value FROM json_each(?2))`,
      )
      .bind(code, list),
    // Someone may have deleted their account and still sit in the room.
    db
      .prepare(
        `INSERT INTO room_players (user_id, code)
         SELECT id, ?1 FROM user WHERE id IN (SELECT value FROM json_each(?2))
         ON CONFLICT DO NOTHING`,
      )
      .bind(code, list),
  ])
}

/** Adds one finished game to the figures of everyone in it. */
export async function saveTally(db: D1Database, rows: ReturnType<typeof tally>): Promise<void> {
  if (rows.length === 0) return
  await db
    .prepare(
      `INSERT INTO players (user_id, rooms_played, rooms_won)
       SELECT user.id, 1, value ->> 'won'
       FROM json_each(?1) JOIN user ON user.id = value ->> 'account'
       WHERE true
       ON CONFLICT DO UPDATE SET rooms_played = rooms_played + 1,
         rooms_won = rooms_won + excluded.rooms_won`,
    )
    .bind(JSON.stringify(rows))
    .run()
}

export const forgottenSince = (now: number) => now - FORGOTTEN_AFTER
