import { type Board2048, type Friend2048, WORTH_COUNTING, weekStart } from '@games/core'
import { usernameOf } from './auth.ts'
import { CIRCLE } from './circle.ts'

/** People whose figures are counted in one go. The rest follows at the next look. */
const COUNTED_AT_ONCE = 20

/**
 * Counts the games of everyone in the circle whose figures are out of date. `?2` is the start of
 * the week and `?3` is now. Long records wait before they are counted again, as with words. The
 * rule for what counts is that of `counts2048` in core.
 */
export const COUNT_2048 = `
WITH circle AS (
  -- The table of the games has an "id" too, so this one is written out.
  SELECT people.id, (SELECT max(rev) FROM games_2048 WHERE user_id = people.id) AS newest
  FROM (${CIRCLE}) people
), changed AS (
  SELECT circle.id, newest FROM circle LEFT JOIN tallies_2048 ON user_id = circle.id
  WHERE newest IS NOT NULL
    AND (rev IS NULL OR (rev <> newest AND counted_at + max(played - 100, 0) * 300 <= ?3))
  ORDER BY circle.id <> ?1, counted_at
  LIMIT ${COUNTED_AT_ONCE}
)
INSERT INTO tallies_2048
  (user_id, rev, played, best, top, total, week, week_best, counted_at)
SELECT changed.id, newest, count(score), coalesce(max(score), 0), coalesce(max(top), 0),
  coalesce(sum(score), 0), ?2,
  -- The week goes by the time the server got a game. Games from before the account have none.
  coalesce(max(score) FILTER (WHERE imported = 0 AND received_at >= ?2), 0), ?3
FROM changed LEFT JOIN games_2048 game
  ON game.user_id = changed.id AND (state = 2 OR (state = 1 AND top >= ${WORTH_COUNTING}))
GROUP BY changed.id
ON CONFLICT DO UPDATE SET rev = excluded.rev, played = excluded.played, best = excluded.best,
  top = excluded.top, total = excluded.total, week = excluded.week,
  week_best = excluded.week_best, counted_at = excluded.counted_at`

/** Whoever has sent nothing since the week began has no figure for it. */
const READ_BOARD = `
SELECT circle.id = ?1 AS you, email, name, coalesce(played, 0) AS played, coalesce(best, 0) AS best,
  coalesce(top, 0) AS top, coalesce(total, 0) AS total,
  CASE week WHEN ?2 THEN week_best ELSE 0 END AS week, coalesce(rooms_won, 0) AS rooms
FROM (${CIRCLE}) circle JOIN user ON user.id = circle.id
LEFT JOIN tallies_2048 ON tallies_2048.user_id = circle.id
LEFT JOIN players_2048 ON players_2048.user_id = circle.id
ORDER BY email`

type Row = Omit<Friend2048, 'username'> & { you: number; email: string }

export async function readBoard2048(db: D1Database, id: string, now: number): Promise<Board2048> {
  const week = weekStart(now)
  const [, read] = await db.batch<Row>([
    db.prepare(COUNT_2048).bind(id, week, now),
    db.prepare(READ_BOARD).bind(id, week),
  ])
  const people = (read?.results ?? []).map(({ you, email, ...figures }) => ({
    you: you === 1,
    person: { username: usernameOf(email), ...figures } satisfies Friend2048,
  }))
  const you = people.find((row) => row.you)?.person
  if (!you) throw new Error('A player without an account')
  return { you, friends: people.filter((row) => !row.you).map(({ person }) => person) }
}
