import { decodeGames, SYNC_LIMIT, type SyncedGame, settle, WORD_LENGTH } from '@games/core'
import type { Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { allowed } from './counts.ts'
import { COUNT_REQUESTS } from './friends.ts'
import { type App, fail, fromThisSite, readJson } from './http.ts'
import { syncRequest } from './messages.ts'

/** 200 games of six guesses are 12 KB. */
export const syncBody = bodyLimit({
  maxSize: 16_000,
  onError: (c) => fail(c, 413, 'too_large', 'Too much data'),
})

/**
 * Saves games by the merge rules of `replaces` in core. The rules stand in the statement itself,
 * so that two devices that write at the same moment cannot both win. A copy that loses changes
 * nothing, and costs no write.
 */
const SAVE_GAMES = `
INSERT INTO results (user_id, pack, no, status, guesses, n, hard, imported, finished_at,
                     received_at, rev)
SELECT ?1, ?2, game ->> 0, game ->> 1, game ->> 2, game ->> 3, game ->> 4, game ->> 5, game ->> 6,
       ?4, (SELECT coalesce(max(rev), 0) + 1 FROM results WHERE user_id = ?1)
FROM (SELECT value AS game FROM json_each(?3))
WHERE true
ON CONFLICT (user_id, pack, no) DO UPDATE SET
  status = excluded.status, guesses = excluded.guesses, n = excluded.n, hard = excluded.hard,
  imported = excluded.imported, finished_at = excluded.finished_at,
  -- Another copy of a finished game must not count again for the week.
  received_at = CASE WHEN results.finished_at IS NULL THEN excluded.received_at
                     ELSE results.received_at END,
  rev = excluded.rev
WHERE CASE
  WHEN results.finished_at IS NULL THEN
    excluded.finished_at IS NOT NULL
    OR (excluded.n > results.n
        AND substr(excluded.guesses, 1, length(results.guesses)) = results.guesses)
  ELSE excluded.finished_at IS NOT NULL
    AND (excluded.finished_at, excluded.n, excluded.guesses)
      < (results.finished_at, results.n, results.guesses)
END`

/**
 * All games that changed since a revision, and those just sent, whoever won. In the same form
 * as `encodeGames`, joined by the database, so that a whole archive costs little time here.
 * A browser that knows a later revision than the newest one here has seen the database before it
 * was set back to an earlier day. It gets everything, and a lower revision, which tells it so.
 */
export const READ_GAMES = `
WITH newest AS (SELECT coalesce(max(rev), 0) AS rev FROM results WHERE user_id = ?1)
SELECT (SELECT rev FROM newest) AS rev, group_concat(
  no || ' ' || (hard + 2 * imported) || ' ' || coalesce(finished_at, 0) || ' ' || guesses,
  char(10)) AS games
FROM (
  SELECT * FROM results
  WHERE user_id = ?1
    -- The plus keeps SQLite from reading the whole pack. The other index finds what is new.
    AND +pack = ?2
    AND rev > (SELECT CASE WHEN rev < ?3 THEN 0 ELSE ?3 END FROM newest)
  UNION
  SELECT * FROM results
  WHERE user_id = ?1 AND pack = ?2 AND no IN (SELECT value ->> 0 FROM json_each(?4))
)`

interface Rules<Game> {
  decode(text: string): Game[] | null
  /** Whether a browser sends this many at once. */
  fits(games: readonly Game[]): boolean
  /** The name of the count, for one account and day. */
  count: string
  limit: number
  /** What the games add to the count. */
  weigh(games: readonly Game[]): number
  exchange(db: D1Database, player: string, since: number, games: readonly Game[]): Promise<Exchange>
}

/** Takes the games that changed in a browser, and gives back what changed elsewhere. */
export const syncRoute =
  <Game>({ decode, fits, count, limit, weigh, exchange }: Rules<Game>) =>
  async (c: Context<App>) => {
    const { id } = c.var.account
    if (!fromThisSite(c)) return fail(c, 403, 'wrong_origin', 'Not allowed from another site')
    const { success } = await c.env.SYNC.limit({ key: id })
    if (!success) return fail(c, 429, 'slow_down', 'Too many changes at once. Wait a minute')
    const body = syncRequest.safeParse(await readJson(c))
    const games = body.success ? decode(body.data.games) : null
    if (!body.success || !games || !fits(games)) {
      return fail(c, 400, 'bad_request', 'These games cannot be read')
    }

    if (body.data.player !== id) {
      return fail(c, 409, 'other_account', 'Someone else has signed in here')
    }
    const day = { hours: 24, limit }
    if (games.length > 0 && !(await allowed(c.env.DB, `${count} ${id}`, day, weigh(games)))) {
      return fail(c, 429, 'slow_down', 'Too many games in one day. The rest waits until tomorrow')
    }
    c.header('cache-control', 'no-store')
    return c.json(await exchange(c.env.DB, id, body.data.since, games))
  }

/** For the packs of words. */
export const sync = (c: Context<App>) =>
  syncRoute<SyncedGame>({
    decode: decodeGames,
    fits: ({ length }) => length <= SYNC_LIMIT,
    count: 'games',
    // More than twice the whole archive. Each game can cost two of the 100,000 rows of a day.
    limit: 5000,
    weigh: ({ length }) => length,
    exchange: (db, player, since, games) =>
      exchange(db, player, c.req.param('pack') ?? '', since, games),
  })(c)

export interface Exchange {
  /** Ask with this number next time. */
  rev: number
  games: string
  /** How many people want to be friends and wait for an answer. */
  asked: number
}

export async function exchange(
  db: D1Database,
  player: string,
  pack: string,
  since: number,
  games: readonly SyncedGame[],
): Promise<Exchange> {
  const now = Date.now()
  const rows = games.length === 0 ? [] : await settleAll(db, pack, games, now)
  const list = JSON.stringify(rows)
  const save = db.prepare(SAVE_GAMES).bind(player, pack, list, now)
  const read = db.prepare(READ_GAMES).bind(player, pack, since, list)
  const requests = db.prepare(COUNT_REQUESTS).bind(player)
  const answers = await db.batch<{ rev: number; games: string | null; asked: number }>(
    rows.length === 0 ? [requests, read] : [save, requests, read],
  )
  const row = answers.at(-1)?.results[0]
  const asked = answers.at(-2)?.results[0]?.asked ?? 0
  return { rev: row?.rev ?? 0, games: row?.games ?? '', asked }
}

/** The rows to store. Works while the puzzles are switched off too, since it tells no answer. */
async function settleAll(db: D1Database, pack: string, games: readonly SyncedGame[], now: number) {
  const answers = await db
    .prepare('SELECT answers FROM packs WHERE pack = ?')
    .bind(pack)
    .first<string>('answers')
  const count = (answers?.length ?? 0) / WORD_LENGTH
  return games
    .filter(({ no }) => no < count)
    .map((game) => {
      const answer = answers?.slice(game.no * WORD_LENGTH, (game.no + 1) * WORD_LENGTH) ?? ''
      const { no, guesses, hard, imported, finishedAt } = settle(game, answer, now)
      const status = finishedAt === null ? 'playing' : guesses.at(-1) === answer ? 'won' : 'lost'
      return [
        no,
        status,
        guesses.join(),
        guesses.length,
        hard ? 1 : 0,
        imported ? 1 : 0,
        finishedAt,
      ]
    })
}

/**
 * Judges the stored results of one puzzle again, after the owner corrected its word. Goes through
 * every result, which is fine for something so rare. A new revision tells every device.
 */
export function judgeAgain(db: D1Database, pack: string, no: number, answer: string) {
  return db
    .prepare(
      `UPDATE results SET
         status = CASE WHEN guesses LIKE '%' || ?3 THEN 'won' WHEN n = 6 THEN 'lost'
                       ELSE 'playing' END,
         finished_at = CASE WHEN guesses LIKE '%' || ?3 OR n = 6
                            THEN coalesce(finished_at, received_at) END,
         rev = (SELECT max(rev) + 1 FROM results AS own WHERE own.user_id = results.user_id)
       WHERE pack = ?1 AND no = ?2`,
    )
    .bind(pack, no, answer)
}
