import {
  type Circle,
  type Comparison,
  cleanUsername,
  type Friend,
  type FriendResult,
  type FriendRoom,
  MOST_FRIENDS,
  usernameProblem,
  weekStart,
} from '@games/core'
import { type Context, Hono, type MiddlewareHandler } from 'hono'
import { signedIn } from './accounts.ts'
import { addressFor, usernameOf } from './auth.ts'
import { allowed } from './counts.ts'
import { type App, fail, fromThisSite, readJson, smallBody } from './http.ts'
import { friendRequest, roomsSwitch } from './messages.ts'
import { forgottenSince } from './room-presence.ts'

/** Tries to add someone. Also keeps a script from asking for one username after the other. */
const ASKED_IN_A_DAY = { hours: 24, limit: 100 }
/** Longer lists of requests than this are the work of a script. */
const MOST_REQUESTS = 50

/** Both want it, so they are friends. `?1` is the player. */
const FRIENDS = `
SELECT mine.friend_id AS id, max(mine.at, theirs.at) AS since
FROM friends mine JOIN friends theirs
  ON theirs.user_id = mine.friend_id AND theirs.friend_id = mine.user_id
WHERE mine.user_id = ?1 AND mine.state = 'yes' AND theirs.state = 'yes'`

const CIRCLE = `SELECT ?1 AS id UNION ALL SELECT id FROM (${FRIENDS})`

/**
 * Counts the figures of everyone in `CIRCLE` whose games have changed since they were counted
 * last. `?2` is the start of the week. Points go to the first ten finished puzzles of a day, by
 * the time the server got them, and none to games that were played before the account.
 */
const COUNT_AGAIN = `
WITH stale AS (
  SELECT id, (SELECT max(rev) FROM results WHERE user_id = id) AS rev
  FROM (${CIRCLE})
  WHERE (SELECT max(rev) FROM results WHERE user_id = id)
     IS NOT (SELECT rev FROM tallies WHERE user_id = id)
), games AS (
  SELECT user_id, status, n, received_at, imported,
    row_number() OVER (PARTITION BY user_id ORDER BY finished_at, no)
      - row_number() OVER (PARTITION BY user_id, status ORDER BY finished_at, no) AS run,
    row_number() OVER (PARTITION BY user_id, imported, received_at / 86400000
                       ORDER BY received_at, finished_at, no) AS nth
  FROM stale CROSS JOIN results ON user_id = id
  WHERE pack = 'past' AND finished_at IS NOT NULL
), totals AS (
  SELECT user_id, count(*) AS played, sum(status = 'won') AS won,
    sum(CASE status WHEN 'won' THEN n ELSE 7 END) AS guesses,
    sum(CASE WHEN status = 'won' AND imported = 0 AND received_at >= ?2 AND nth <= 10
             THEN 7 - n ELSE 0 END) AS points
  FROM games GROUP BY user_id
), streaks AS (
  SELECT user_id, max(wins) AS best
  FROM (SELECT user_id, count(*) AS wins FROM games WHERE status = 'won' GROUP BY user_id, run)
  GROUP BY user_id
)
INSERT INTO tallies (user_id, rev, played, won, guesses, streak, week, points)
SELECT id, rev, coalesce(played, 0), coalesce(won, 0), coalesce(guesses, 0), coalesce(best, 0), ?2,
  coalesce(points, 0)
FROM stale LEFT JOIN totals ON totals.user_id = id LEFT JOIN streaks ON streaks.user_id = id
WHERE rev IS NOT NULL
ON CONFLICT DO UPDATE SET rev = excluded.rev, played = excluded.played, won = excluded.won,
  guesses = excluded.guesses, streak = excluded.streak, week = excluded.week,
  points = excluded.points`

const FIGURES = `
  user.email, user.name, coalesce(played, 0) AS played, coalesce(won, 0) AS won,
  coalesce(guesses, 0) AS guesses, coalesce(streak, 0) AS streak,
  CASE week WHEN ?2 THEN points ELSE 0 END AS points,
  coalesce(rooms_played, 0) AS roomsPlayed, coalesce(rooms_won, 0) AS roomsWon`

const WITH_FIGURES = `
  JOIN user ON user.id = circle.id
  LEFT JOIN tallies ON tallies.user_id = circle.id
  LEFT JOIN players ON players.user_id = circle.id`

const READ_CIRCLE = `
SELECT circle.id = ?1 AS you, ${FIGURES} FROM (${CIRCLE}) circle ${WITH_FIGURES}
ORDER BY user.email`

/** What others want of the player and the other way round, as long as it is not mutual. */
const READ_REQUESTS = `
SELECT email, name, 1 AS incoming, theirs.at FROM friends theirs JOIN user ON user.id = theirs.user_id
WHERE theirs.friend_id = ?1 AND theirs.state = 'yes'
  AND NOT EXISTS (SELECT 1 FROM friends WHERE user_id = ?1 AND friend_id = theirs.user_id)
UNION ALL
SELECT email, '', 0, mine.at FROM friends mine JOIN user ON user.id = mine.friend_id
WHERE mine.user_id = ?1 AND mine.state = 'yes'
  AND NOT EXISTS (SELECT 1 FROM friends
                  WHERE user_id = mine.friend_id AND friend_id = ?1 AND state = 'yes')
ORDER BY 4 DESC`

const READ_ROOMS = `
SELECT code, rooms.players, locked, playing, user.email
FROM (${FRIENDS}) friend
JOIN room_players ON room_players.user_id = friend.id
JOIN rooms USING (code)
JOIN user ON user.id = friend.id
LEFT JOIN players ON players.user_id = friend.id
WHERE coalesce(show_rooms, 1) = 1 AND changed_at > ?2
ORDER BY changed_at DESC, code, user.email`

/** How many requests wait for an answer. Sent along with every sync. */
export const COUNT_REQUESTS = `
SELECT count(*) AS asked FROM friends theirs
WHERE friend_id = ?1 AND state = 'yes'
  AND NOT EXISTS (SELECT 1 FROM friends WHERE user_id = ?1 AND friend_id = theirs.user_id)`

type FigureRow = Omit<Friend, 'username'> & { email: string }

function friendOf({ email, name, ...tally }: FigureRow): Friend {
  const { points, played, won, guesses, streak, roomsPlayed, roomsWon } = tally
  const figures = { points, played, won, guesses, streak, roomsPlayed, roomsWon }
  return { username: usernameOf(email), name, ...figures }
}

interface RoomRow {
  code: string
  players: number
  locked: number
  playing: number
  email: string
}

function byRoom(rows: readonly RoomRow[]): FriendRoom[] {
  const rooms = new Map<string, FriendRoom>()
  for (const { code, players, locked, playing, email } of rows) {
    const known = rooms.get(code)
    if (known) known.friends.push(usernameOf(email))
    else {
      const friends = [usernameOf(email)]
      rooms.set(code, { code: locked ? null : code, players, playing: playing === 1, friends })
    }
  }
  return [...rooms.values()]
}

async function readCircle(db: D1Database, id: string, now: number): Promise<Circle> {
  const week = weekStart(now)
  const [, circle, requests, rooms, own] = await db.batch<Record<string, unknown>>([
    db.prepare(COUNT_AGAIN).bind(id, week),
    db.prepare(READ_CIRCLE).bind(id, week),
    db.prepare(READ_REQUESTS).bind(id),
    db.prepare(READ_ROOMS).bind(id, forgottenSince(now)),
    db.prepare('SELECT show_rooms FROM players WHERE user_id = ?').bind(id),
  ])
  const people = (circle?.results ?? []) as unknown as (FigureRow & { you: number })[]
  const open = (requests?.results ?? []) as { email: string; name: string; incoming: number }[]
  const you = people.find((row) => row.you === 1)
  if (!you) throw new Error('A player without an account')
  return {
    you: friendOf(you),
    friends: people.filter((row) => row.you !== 1).map(friendOf),
    asked: open
      .filter(({ incoming }) => incoming === 1)
      .slice(0, MOST_REQUESTS)
      .map(({ email, name }) => ({ username: usernameOf(email), name })),
    waiting: open.filter(({ incoming }) => incoming === 0).map(({ email }) => usernameOf(email)),
    rooms: byRoom((rooms?.results ?? []) as unknown as RoomRow[]),
    showRooms: own?.results[0]?.show_rooms !== 0,
  }
}

/** The id behind a username in the address, or null if nobody has it. */
async function idOf(c: Context<App>): Promise<string | null> {
  const username = c.req.param('username') ?? ''
  if (usernameProblem(username)) return null
  return c.env.DB.prepare('SELECT id FROM user WHERE email = ?')
    .bind(addressFor(cleanUsername(username)))
    .first<string>('id')
}

const nobody = (c: Context) => fail(c, 404, 'no_player', 'Nobody has this username')

export const friends = new Hono<App>()

const slowDown: MiddlewareHandler<App> = async (c, next) => {
  if (c.req.method !== 'GET' && !fromThisSite(c)) {
    return fail(c, 403, 'wrong_origin', 'Not allowed from another site')
  }
  const { success } = await c.env.FRIENDS.limit({ key: c.var.account.id })
  if (!success) return fail(c, 429, 'slow_down', 'Too many requests. Wait a minute')
  c.header('cache-control', 'no-store')
  return next()
}
friends.use(signedIn, slowDown)

const answerWithCircle = async (c: Context<App>) =>
  c.json(await readCircle(c.env.DB, c.var.account.id, Date.now()))

friends.get('/', answerWithCircle)

/** Asks someone, or says yes to someone who has asked. Both are the same wish. */
friends.post('/', smallBody, async (c) => {
  const body = friendRequest.safeParse(await readJson(c))
  if (!body.success) return nobody(c)
  const { DB } = c.env
  const { id, username } = c.var.account
  const wanted = body.data.username
  if (wanted === username) return fail(c, 400, 'yourself', 'That is your own username')
  if (!(await allowed(DB, `ask ${id}`, ASKED_IN_A_DAY))) {
    return fail(c, 429, 'slow_down', 'Too many requests for one day. Try again tomorrow')
  }
  const friend = await DB.prepare('SELECT id FROM user WHERE email = ?')
    .bind(addressFor(wanted))
    .first<string>('id')
  if (friend === null) return nobody(c)
  const { meta } = await DB.prepare(
    `INSERT INTO friends (user_id, friend_id, state, at)
     SELECT ?1, ?2, 'yes', ?3
     WHERE (SELECT count(*) FROM friends
            WHERE user_id = ?1 AND state = 'yes' AND friend_id <> ?2) < ?4
     ON CONFLICT DO UPDATE SET state = 'yes', at = excluded.at WHERE state <> 'yes'`,
  )
    .bind(id, friend, Date.now(), MOST_FRIENDS)
    .run()
  if (meta.changes === 0 && !(await wants(DB, id, friend))) {
    return fail(c, 409, 'full', `You can have up to ${MOST_FRIENDS} friends and open requests`)
  }
  return answerWithCircle(c)
})

const wants = (db: D1Database, id: string, friend: string) =>
  db
    .prepare("SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ? AND state = 'yes'")
    .bind(id, friend)
    .first()

friends.patch('/', smallBody, async (c) => {
  const body = roomsSwitch.safeParse(await readJson(c))
  if (!body.success) return fail(c, 400, 'bad_request', 'That setting does not exist')
  await c.env.DB.prepare(
    `INSERT INTO players (user_id, show_rooms) VALUES (?, ?)
     ON CONFLICT DO UPDATE SET show_rooms = excluded.show_rooms`,
  )
    .bind(c.var.account.id, Number(body.data.showRooms))
    .run()
  return answerWithCircle(c)
})

/** Turns down a request for good. The other one is not told, and asking again changes nothing. */
friends.post('/:username/decline', smallBody, async (c) => {
  const friend = await idOf(c)
  if (friend === null) return nobody(c)
  await c.env.DB.prepare(
    `INSERT INTO friends (user_id, friend_id, state, at)
     SELECT friend_id, user_id, 'no', ?3 FROM friends
     WHERE user_id = ?2 AND friend_id = ?1 AND state = 'yes'
     ON CONFLICT DO NOTHING`,
  )
    .bind(c.var.account.id, friend, Date.now())
    .run()
  return answerWithCircle(c)
})

/** Ends a friendship on both sides, or takes back a request. */
friends.delete('/:username', async (c) => {
  const friend = await idOf(c)
  if (friend === null) return nobody(c)
  const { DB } = c.env
  const { id } = c.var.account
  await DB.batch([
    // Their wish goes too, or it would come back at once as a request. A "no" of theirs stays.
    DB.prepare(
      `DELETE FROM friends WHERE user_id = ?2 AND friend_id = ?1 AND state = 'yes'
         AND EXISTS (SELECT 1 FROM friends WHERE user_id = ?1 AND friend_id = ?2 AND state = 'yes')`,
    ).bind(id, friend),
    DB.prepare("DELETE FROM friends WHERE user_id = ? AND friend_id = ? AND state = 'yes'").bind(
      id,
      friend,
    ),
  ])
  return answerWithCircle(c)
})

/** How friends did on one puzzle. */
friends.get('/puzzles/:no', async (c) => {
  const no = Number(c.req.param('no'))
  if (!Number.isInteger(no) || no < 0) return fail(c, 404, 'not_found', 'There is no such puzzle')
  const { results } = await c.env.DB.prepare(
    `SELECT email, name, guesses FROM (${FRIENDS}) friend
     JOIN results ON user_id = friend.id AND pack = 'past' AND no = ?2 AND finished_at IS NOT NULL
     JOIN user ON user.id = friend.id
     ORDER BY status = 'lost', n, email`,
  )
    .bind(c.var.account.id, no)
    .all<{ email: string; name: string; guesses: string }>()
  const played: FriendResult[] = results.map(({ email, name, guesses }) => ({
    username: usernameOf(email),
    name,
    guesses: guesses.split(','),
  }))
  return c.json(played)
})

friends.get('/:username', async (c) => {
  const friend = await idOf(c)
  const { DB } = c.env
  const { id } = c.var.account
  const since =
    friend === null
      ? null
      : await DB.prepare(`SELECT since FROM (${FRIENDS}) WHERE id = ?2`)
          .bind(id, friend)
          .first<number>('since')
  // The same answer for a stranger as for a name that nobody has.
  if (friend === null || since === null) {
    return fail(c, 404, 'no_friend', 'This player is not one of your friends')
  }
  const week = weekStart(Date.now())
  const [, people, shared] = await DB.batch<Record<string, unknown>>([
    DB.prepare(COUNT_AGAIN).bind(id, week),
    DB.prepare(
      `SELECT circle.id = ?1 AS you, ${FIGURES}
       FROM (SELECT ?1 AS id UNION ALL SELECT ?3) circle ${WITH_FIGURES}`,
    ).bind(id, week, friend),
    DB.prepare(
      `SELECT mine.no, CASE mine.status WHEN 'lost' THEN 7 ELSE mine.n END AS you,
              CASE theirs.status WHEN 'lost' THEN 7 ELSE theirs.n END AS friend
       FROM results mine CROSS JOIN results theirs
         ON theirs.user_id = ?2 AND theirs.pack = mine.pack AND theirs.no = mine.no
       WHERE mine.user_id = ?1 AND mine.pack = 'past'
         AND mine.finished_at IS NOT NULL AND theirs.finished_at IS NOT NULL
       ORDER BY mine.no DESC`,
    ).bind(id, friend),
  ])
  const rows = (people?.results ?? []) as unknown as (FigureRow & { you: number })[]
  const [mine, theirs] = [rows.find((row) => row.you === 1), rows.find((row) => row.you !== 1)]
  if (!mine || !theirs) throw new Error('A friend without an account')
  const comparison: Comparison = {
    you: friendOf(mine),
    friend: friendOf(theirs),
    friendsSince: since,
    shared: (shared?.results ?? []) as unknown as Comparison['shared'],
  }
  return c.json(comparison)
})
