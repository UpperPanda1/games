import {
  bestStreak,
  type Circle,
  type Comparison,
  cleanUsername,
  type Friend,
  type FriendResult,
  type FriendRoom,
  MOST_FRIENDS,
  usernameProblem,
  weekPoints,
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

/** People whose figures are counted in one go. The rest follows at the next look. */
const COUNTED_AT_ONCE = 20

/**
 * The games of everyone in `CIRCLE` whose figures are out of date, one row for each player. `?2` is
 * the start of the week and `?3` is now. A window function would be shorter, but reads every game
 * seven times as often, and rows are what the free plan counts. After 100 games a player waits 0.3
 * seconds for each further one before the next count, so that a long record that changes all the
 * time cannot use up the day.
 */
export const READ_CHANGED = `
WITH circle AS (
  SELECT id, (SELECT max(rev) FROM results WHERE user_id = id) AS newest FROM (${CIRCLE})
), changed AS (
  SELECT id, newest FROM circle LEFT JOIN tallies ON user_id = id
  WHERE newest IS NOT NULL AND (rev IS NULL OR (
    (rev <> newest OR week <> ?2) AND counted_at + max(played - 100, 0) * 300 <= ?3))
  ORDER BY id <> ?1, counted_at
  LIMIT ${COUNTED_AT_ONCE}
)
SELECT id, newest AS rev, (
  SELECT json_array(count(*), count(*) FILTER (WHERE status = 'won'),
    coalesce(sum(CASE status WHEN 'won' THEN n ELSE 7 END), 0),
    coalesce(group_concat(status = 'won', '' ORDER BY finished_at, no), ''),
    -- Points go by the time the server got a game, and none to games from before the account.
    json_group_array(json_array(received_at, CASE status WHEN 'won' THEN 7 - n ELSE 0 END)
      ORDER BY received_at, finished_at, no) FILTER (WHERE imported = 0 AND received_at >= ?2))
  FROM results WHERE user_id = id AND pack = 'past' AND finished_at IS NOT NULL
) AS counted
FROM changed`

/** An older count never takes the place of a newer one, and an account can be gone by now. */
const SAVE_COUNTED = `
INSERT INTO tallies (user_id, rev, played, won, guesses, streak, week, points, counted_at)
SELECT user.id, v ->> 1, v ->> 2, v ->> 3, v ->> 4, v ->> 5, ?2, v ->> 6, ?3
FROM (SELECT value AS v FROM json_each(?1)) JOIN user ON user.id = v ->> 0
WHERE true
ON CONFLICT DO UPDATE SET rev = excluded.rev, played = excluded.played, won = excluded.won,
  guesses = excluded.guesses, streak = excluded.streak, week = excluded.week,
  points = excluded.points, counted_at = excluded.counted_at
WHERE excluded.week >= week AND (excluded.rev >= rev OR excluded.counted_at > counted_at)`

/** `counted`: finished, won, guesses, wins and losses in order, and the games of this week. */
type Counted = [number, number, number, string, [at: number, points: number][]]

/** Brings the figures of a player and all friends up to date, if any of them have changed. */
async function countAgain(db: D1Database, id: string, now: number): Promise<void> {
  const week = weekStart(now)
  const { results } = await db
    .prepare(READ_CHANGED)
    .bind(id, week, now)
    .all<{ id: string; rev: number; counted: string }>()
  if (results.length === 0) return
  const rows = results.map(({ id, rev, counted }) => {
    const [played, won, guesses, marks, recent]: Counted = JSON.parse(counted)
    return [id, rev, played, won, guesses, bestStreak(marks), weekPoints(recent)]
  })
  await db.prepare(SAVE_COUNTED).bind(JSON.stringify(rows), week, now).run()
}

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

const READ_DECLINED = `
SELECT email FROM friends JOIN user ON user.id = friend_id
WHERE user_id = ? AND state = 'no' ORDER BY email`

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
  await countAgain(db, id, now)
  const [circle, requests, rooms, own, declined] = await db.batch<Record<string, unknown>>([
    db.prepare(READ_CIRCLE).bind(id, weekStart(now)),
    db.prepare(READ_REQUESTS).bind(id),
    db.prepare(READ_ROOMS).bind(id, forgottenSince(now)),
    db.prepare('SELECT show_rooms FROM players WHERE user_id = ?').bind(id),
    db.prepare(READ_DECLINED).bind(id),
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
    declined: ((declined?.results ?? []) as { email: string }[]).map(({ email }) =>
      usernameOf(email),
    ),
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
     ON CONFLICT DO UPDATE SET show_rooms = excluded.show_rooms
     WHERE show_rooms <> excluded.show_rooms`,
  )
    .bind(c.var.account.id, Number(body.data.showRooms))
    .run()
  return answerWithCircle(c)
})

/** Turns down a request. The other one is not told, and asking again changes nothing. */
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

/** Ends a friendship on both sides, takes back a request, or forgets that one was turned down. */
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
    DB.prepare('DELETE FROM friends WHERE user_id = ? AND friend_id = ?').bind(id, friend),
  ])
  return answerWithCircle(c)
})

/** How friends did on one puzzle. */
friends.get('/puzzles/:no', async (c) => {
  const no = Number(c.req.param('no'))
  if (!/^\d{1,5}$/.test(c.req.param('no')))
    return fail(c, 404, 'not_found', 'There is no such puzzle')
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
  const now = Date.now()
  await countAgain(DB, id, now)
  const [people, shared] = await DB.batch<Record<string, unknown>>([
    DB.prepare(
      `SELECT circle.id = ?1 AS you, ${FIGURES}
       FROM (SELECT ?1 AS id UNION ALL SELECT ?3) circle ${WITH_FIGURES}`,
    ).bind(id, weekStart(now), friend),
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
