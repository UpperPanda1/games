import {
  decodeSent2048,
  type Kept2048,
  MOST_MOVES_2048,
  type Sent2048,
  SYNC_GAMES_2048,
  SYNC_MOVES_2048,
  settle2048,
} from '@games/core'
import { bodyLimit } from 'hono/body-limit'
import { COUNT_REQUESTS } from './friends.ts'
import { fail } from './http.ts'
import { type Exchange, syncRoute } from './sync.ts'

/** The longest game alone, or many short ones. */
export const syncBody2048 = bodyLimit({
  maxSize: MOST_MOVES_2048 + 1000,
  onError: (c) => fail(c, 413, 'too_large', 'Too much data'),
})

/** In the order of `state` in the table. */
const STATES: readonly Kept2048['state'][] = ['open', 'left', 'over']

/** Saves games by the rule of `replaces2048` in core, as `SAVE_GAMES` does for words. */
const SAVE_2048 = `
INSERT INTO games_2048 (user_id, id, state, imported, n, score, top, played_at, moves,
                        received_at, rev)
SELECT ?1, game ->> 0, game ->> 1, game ->> 2, game ->> 3, game ->> 4, game ->> 5, game ->> 6,
       game ->> 7, ?3, (SELECT coalesce(max(rev), 0) + 1 FROM games_2048 WHERE user_id = ?1)
FROM (SELECT value AS game FROM json_each(?2))
WHERE true
ON CONFLICT (user_id, id) DO UPDATE SET
  state = excluded.state, imported = excluded.imported, n = excluded.n, score = excluded.score,
  top = excluded.top, played_at = excluded.played_at, moves = excluded.moves,
  -- Another copy of a game that has ended must not move it to another week.
  received_at = CASE state WHEN 0 THEN excluded.received_at ELSE received_at END,
  rev = excluded.rev
WHERE state < 2 AND (excluded.n, excluded.state) > (n, state)`

/** As `READ_GAMES`, in the form of `encodeKept2048`. */
export const READ_2048 = `
WITH newest AS (SELECT coalesce(max(rev), 0) AS rev FROM games_2048 WHERE user_id = ?1)
SELECT (SELECT rev FROM newest) AS rev, group_concat(
  id || ' ' || state || ' ' || imported || ' ' || n || ' ' || score || ' ' || top || ' '
    || played_at || ' ' || moves, char(10)) AS games
FROM (
  -- Left to itself, SQLite reads every game of the player.
  SELECT * FROM games_2048 INDEXED BY games_2048_rev
  WHERE user_id = ?1 AND rev > (SELECT CASE WHEN rev < ?2 THEN 0 ELSE ?2 END FROM newest)
  UNION
  SELECT * FROM games_2048
  WHERE user_id = ?1 AND id IN (SELECT value ->> 0 FROM json_each(?3))
)`

/** A short game counts as this many moves, because each one costs rows. */
const LEAST_WEIGHT = 1000

const movesOf = (games: readonly Sent2048[]) =>
  games.reduce((sum, { moves }) => sum + moves.length, 0)

export const sync2048 = syncRoute<Sent2048>({
  decode: decodeSent2048,
  fits: (games) =>
    games.length <= 1 || (games.length <= SYNC_GAMES_2048 && movesOf(games) <= SYNC_MOVES_2048),
  count: '2048',
  // More than anyone can play, and little enough for the database.
  limit: 2_000_000,
  weigh: (games) => games.reduce((sum, { moves }) => sum + Math.max(moves.length, LEAST_WEIGHT), 0),
  exchange: exchange2048,
})

export async function exchange2048(
  db: D1Database,
  player: string,
  since: number,
  games: readonly Sent2048[],
): Promise<Exchange> {
  const now = Date.now()
  const rows = games.flatMap((sent) => {
    const game = settle2048(sent, now)
    return game ? [rowOf(game)] : []
  })
  const list = JSON.stringify(rows)
  const ids = JSON.stringify(rows.map(([id]) => [id]))
  const save = db.prepare(SAVE_2048).bind(player, list, now)
  const read = db.prepare(READ_2048).bind(player, since, ids)
  const requests = db.prepare(COUNT_REQUESTS).bind(player)
  const answers = await db.batch<{ rev: number; games: string | null; asked: number }>(
    rows.length === 0 ? [requests, read] : [save, requests, read],
  )
  const row = answers.at(-1)?.results[0]
  const asked = answers.at(-2)?.results[0]?.asked ?? 0
  return { rev: row?.rev ?? 0, games: row?.games ?? '', asked }
}

const rowOf = ({ id, state, imported, n, score, top, at, moves }: Kept2048) =>
  [id, STATES.indexOf(state), imported ? 1 : 0, n, score, top, at, moves] as const
