# Build reference

This file holds what a developer needs open while building. The `puzzles` and `packs` tables, the first routes and the live rooms are built and tested. The tables and queries for accounts were run in SQLite, the engine behind D1, on made-up data. The rest is design, not tested code.

## Stack

| Part | Choice | Why |
| --- | --- | --- |
| Language | TypeScript everywhere | One set of rules shared by browser, API and rooms |
| Interface | React, Vite, React Router, TanStack Query | Well known, quick to build, no server rendering needed |
| Styling | CSS modules with the design tokens as CSS variables | Themes switch by changing variables, no component kit to fight |
| Checks | Biome for formatting and linting, `tsc` for types | One fast tool, one config |
| Saved games | Local storage, one key per puzzle | Small (about 100 KB for every puzzle) and there at once, so the calendar never flashes |
| Offline (phase 1) | Service worker, written by hand | Keeps the app, the words and the pack on the device |
| API | Hono on Workers, Zod for input checks | Small, typed, runs natively on Workers |
| Database access | Hand-written SQL migrations and queries | The tables use `WITHOUT ROWID` and checks that Drizzle cannot generate. |
| Sign-in | Better Auth with a username and a password. Guests have no account on the server | It looks after sessions and cookies |
| Tests | Vitest 5 with Cloudflare's test plugin, Playwright | Tests run against real local D1 and room objects |

The slow part of the password hashing runs in the browser, because it exceeds the free plan's 10 ms of processor time per request. See part 2 of [phase-3.md](phase-3.md).

## Folders

See "Layout" in [CLAUDE.md](../CLAUDE.md).

## Tile marking

Mark exact matches first, then hand out the letters that are left. Marking in one pass gets repeated letters wrong. The code is `packages/core/src/mark.ts`.

Test cases, worked out with the same method (R right, N near, dash absent):

| Guess | Answer | Result |
| --- | --- | --- |
| geese | elude | `-N--R` |
| allow | llama | `NRN--` |
| eerie | there | `N-N-R` |
| sassy | glass | `NN-R-` |
| crane | crane | `RRRRR` |

**Hard mode:** every letter marked right must stay in place, and every letter marked near must appear again, as many times as it was revealed. It can only be switched on before the first guess.

## Database tables

Built: `games_2048`, `tallies_2048` (see [phase-6.md](phase-6.md)), `open_2048`, `players_2048` (see [phase-7.md](phase-7.md)), `puzzles`, `packs`, `reports`, `friends`, `players`, `tallies`, `rooms`, `room_players`, and with accounts `user`, `session`, `account` and `verification` (named by Better Auth), `results` and `counts`. **For these the files in `apps/api/migrations` are the truth.** `results` there has `no`, `imported`, `received_at` and `rev` in place of some columns below, and no `profiles` table exists yet, since the name sits in `user`. The username sits in the column `email`, as `ana@name.invalid`, and `verification` is not used.

What friends, leaderboards and rooms use is explained in part 3 of [phase-3.md](phase-3.md). It replaced `friendships`, `user_stats`, `daily_scoring`, `weekly_points`, `room_boards` and `invites` below.

The design for everything, written before the build:

```sql
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  tz TEXT NOT NULL DEFAULT 'UTC',
  visibility TEXT NOT NULL DEFAULT 'friends'
    CHECK (visibility IN ('private','friends')),
  settings TEXT NOT NULL DEFAULT '{}'      -- theme, tile style, keyboard size
);

CREATE TABLE puzzles (
  pack TEXT NOT NULL,                      -- 'past', later 'own'
  no INTEGER NOT NULL,
  day TEXT NOT NULL,
  answer TEXT NOT NULL CHECK (length(answer) = 5),
  older_answer TEXT CHECK (length(older_answer) = 5),  -- on two-answer days
  PRIMARY KEY (pack, no), UNIQUE (pack, day)
) WITHOUT ROWID;

CREATE TABLE packs (                       -- built, see migrations/0001
  pack TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  version INTEGER NOT NULL,
  answers TEXT NOT NULL                    -- every answer joined, five letters each
) WITHOUT ROWID;

CREATE TABLE results (
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  pack TEXT NOT NULL, puzzle_no INTEGER NOT NULL,
  status TEXT NOT NULL, guesses TEXT NOT NULL,  -- 'slate,brace,crane'
  n INTEGER NOT NULL,
  hard INTEGER NOT NULL DEFAULT 0,
  origin TEXT NOT NULL CHECK (origin IN ('live','import','after_room')),
  points INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER,                     -- from the browser, shown only to its owner
  local_day TEXT,                          -- the player's own date, for the day streak
  finished_at INTEGER, updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, pack, puzzle_no),
  FOREIGN KEY (pack, puzzle_no) REFERENCES puzzles(pack, no),
  CHECK (typeof(n) = 'integer' AND n BETWEEN 1 AND 6),
  CHECK ((status = 'playing' AND n < 6 AND finished_at IS NULL)
      OR (status = 'won' AND finished_at IS NOT NULL)
      OR (status = 'lost' AND n = 6 AND finished_at IS NOT NULL))
) WITHOUT ROWID;
CREATE INDEX results_recent ON results(user_id, finished_at);
CREATE INDEX results_changed ON results(user_id, updated_at);

CREATE TABLE user_stats (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  played INTEGER NOT NULL DEFAULT 0, won INTEGER NOT NULL DEFAULT 0,
  score_sum INTEGER NOT NULL DEFAULT 0     -- a loss adds 7
);
CREATE TABLE puzzle_stats (
  pack TEXT NOT NULL, puzzle_no INTEGER NOT NULL,
  g1 INT DEFAULT 0, g2 INT DEFAULT 0, g3 INT DEFAULT 0,
  g4 INT DEFAULT 0, g5 INT DEFAULT 0, g6 INT DEFAULT 0, lost INT DEFAULT 0,
  PRIMARY KEY (pack, puzzle_no)
) WITHOUT ROWID;
CREATE TABLE daily_scoring (               -- enforces the 10-a-day cap
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  day TEXT NOT NULL, finished INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
) WITHOUT ROWID;
CREATE TABLE weekly_points (
  week TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  points INTEGER NOT NULL, finished INTEGER NOT NULL,
  PRIMARY KEY (week, user_id)
) WITHOUT ROWID;

CREATE TABLE friendships (                 -- one row per pair
  a TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  b TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (a, b), CHECK (a < b)
) WITHOUT ROWID;
CREATE INDEX friendships_b ON friendships(b);

CREATE TABLE rooms (
  id TEXT PRIMARY KEY, code TEXT NOT NULL, config TEXT NOT NULL,
  started_at INTEGER NOT NULL, ended_at INTEGER,
  counted INTEGER NOT NULL DEFAULT 0       -- 1 when two or more people finished
);
CREATE TABLE room_players (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  seat INTEGER NOT NULL,
  user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  place INTEGER NOT NULL, points INTEGER NOT NULL, solved INTEGER NOT NULL,
  guess_total INTEGER NOT NULL, time_ms INTEGER NOT NULL,
  PRIMARY KEY (room_id, seat)
) WITHOUT ROWID;
CREATE INDEX room_players_user ON room_players(user_id);
CREATE TABLE room_boards (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  round INTEGER NOT NULL, seat INTEGER NOT NULL,
  pack TEXT NOT NULL, puzzle_no INTEGER, answer TEXT NOT NULL,
  guesses TEXT NOT NULL, status TEXT NOT NULL, ms INTEGER,
  points INTEGER NOT NULL,
  PRIMARY KEY (room_id, round, seat)
) WITHOUT ROWID;
```

Three small tables complete it: `invites` (a hashed token, its use, expiry and whether it has been used), `reports`, and `switches` (name and value, for unfinished features). `packs.enabled` is the switch for a pack.

- `packs` is a copy of `puzzles`. Run `REBUILD_PACK` (in `apps/api/src/packs.ts`) after every change. It refuses a pack with a missing number, and does nothing when nothing changed.

- `user_stats`, `puzzle_stats` and `weekly_points` are shortcuts. The first two must be rebuildable from `results`, which a script checks.
- `after_room` marks a solo game on a puzzle already seen in a room. It earns no points and stays out of averages.
- Linking a guest to an account deletes the guest by default. Move `room_players` rows to the new account first, inside the link callback.
- On deletion, set the name in `room_players` to "deleted player" before removing the user. The 90-day guest clean-up must do the same.
- Save an unfinished game when the page is hidden or after a pause, not after every guess. The cost estimate allows about 10 row writes for each finished game.

## Queries worth getting right

Upload many saved games at once. The list travels as one JSON value, because D1 allows [100 bound values](https://developers.cloudflare.com/d1/platform/limits/) per query. `apps/api/src/sync.ts` holds the built version, which also breaks ties and counts revisions:

```sql
INSERT INTO results (user_id, pack, puzzle_no, status, guesses, n, hard, origin,
                     local_day, finished_at, updated_at)
SELECT ?1, j.value->>'pack', j.value->>'no', j.value->>'status', j.value->>'g',
       j.value->>'n', j.value->>'hard', 'import',
       j.value->>'day', j.value->>'at', ?3
FROM json_each(?2) j
JOIN puzzles p ON p.pack = j.value->>'pack' AND p.no = j.value->>'no'
WHERE true
ON CONFLICT (user_id, pack, puzzle_no) DO UPDATE SET
  status = excluded.status, guesses = excluded.guesses, n = excluded.n,
  hard = excluded.hard, origin = excluded.origin, local_day = excluded.local_day,
  finished_at = excluded.finished_at, updated_at = excluded.updated_at
WHERE (results.status = 'playing'
       AND (excluded.status <> 'playing'
            OR substr(excluded.guesses, 1, length(results.guesses)) = results.guesses))
   OR (results.status <> 'playing' AND excluded.status <> 'playing'
       AND excluded.finished_at < results.finished_at);
```

The API works out `status` and `n` from the guesses before running this. The query itself applies the merge rules, so two devices syncing at once cannot overwrite each other. Puzzle numbers it does not know are skipped.

The figures on the leaderboards are counted by `countAgain` in `apps/api/src/friends.ts`. It takes only players whose newest `rev` or week differs from the one in `tallies`, 20 at a time. It reads two rows for each finished game, and about four for each friend when nothing has changed. Avoid window functions there: each one reads every game several times more, and D1 counts that. A test holds the number. The browser sorts, with `rank` in `core`.

## API

Built so far: everything about friends, `GET /packs/:pack`, `POST /rooms`, `GET /rooms/:code/socket`, `POST /reports`, `/sign-up`, `/sign-in`, `/sign-out`, everything under `/me` and `/sync`, and everything under `/admin` except `/admin/users`. The rest is design.

All routes start with `/api`. Every write needs an origin check, and those marked "Self" need a session.

| Route | Does | Who |
| --- | --- | --- |
| `GET /packs/:pack` | The encoded puzzles, or "switched off" | Everyone |
| `GET /me` | The account or null, whether accounts are open, the Turnstile key | Everyone |
| `POST /sign-up` | `username`, `key` and, if it is on, the answer of the check for robots. Makes an account and signs in | Everyone, limited |
| `POST /sign-in` | `username` and `key`, which `lib/password.ts` makes from the password | Everyone, limited |
| `POST /me/password` | `current` and `next`, both keys. Ends every other session | Self, limited |
| `POST /sign-out` | End this session, or with `everywhere` all of them | Self |
| `PATCH /me` | Change the name | Self |
| `POST /sync/:pack` | `player`, `since` (a revision) and up to 200 `games`. Answers with the new revision, every game that changed or was sent, in the form of `encodeGames`, and the number of friend requests that wait (`asked`) | Self, 60 a minute and 5,000 games a day |
| `POST /sync/2048` | The same for 2048, in the forms of `encodeSent2048` and `encodeKept2048`. Up to 100 games and 3,000 moves, or one longer game | Self, 60 a minute with the other sync and 2,000,000 moves a day |
| `GET /friends/boards/2048` | A `Board2048`: the figures of the player and all friends | Self, with the limit of the friend routes |
| `GET /puzzles/:pack/:no/stats` | Site average, after 20 finishes | Everyone |
| `GET /friends` | A `Circle`: friends with all their figures, requests both ways, live rooms, and the player's open games of 2048. Every change below answers with the same | Self, 60 a minute with all friend routes |
| `POST /friends` | `username`. Asks someone, or says yes to someone who has asked | Self, 100 a day |
| `POST /friends/:username/decline` | Turns down a request for good | Self |
| `DELETE /friends/:username` | Ends a friendship, or takes back a request | Self |
| `PATCH /friends` | `showRooms`: whether friends see the room you are in | Self |
| `GET /friends/puzzles/:no` | What friends did with one puzzle | Self |
| `POST /rooms` | Create a room, returns a code | Guest or signed in, limited |
| `POST /rooms/2048` | The same for 2048, returns a code of seven letters | Guest or signed in, limited |
| `GET /rooms/:code/socket` | Open the live connection, to either kind of room | Guest or signed in |
| `POST /reports` | Send the owner a message: page, text up to 1,000 letters | Everyone, 3 a minute, 200 waiting at most |
| `GET /me/export`, `DELETE /me` | Download, deletion | Self. Deletion needs a sign-in from the last day |
| `GET /admin` | Next day, days due, on or off, reports. Every change below answers with the same | Owner's key |
| `POST /admin/puzzles` | Add the next day or correct an older one: `no`, `answer`, `again`, `confirm` | Owner's key |
| `POST /admin/pack` | Switch the past puzzles on or off | Owner's key |
| `DELETE /admin/reports/:id`, `DELETE /admin/reports?upTo=` | Remove one report, or all up to one | Owner's key |
| `PATCH /admin/users/:id` | Rename or suspend | Admin only |

**Limits on accounts:** signing in takes 10 tries an hour for one name from one connection, 60 an hour from one connection, and 100 an hour for one name from anywhere. Changing a password has the first two. New accounts: 40 a day from one connection, 1,000 a day in all. On top, 30 requests a minute from one connection. An IPv6 connection counts by its first 56 bits.

## Live room messages

The types are in `packages/core/src/room-view.ts`, and the checks on what a browser sends in `apps/api/src/messages.ts`.

| Browser sends | Server sends |
| --- | --- |
| `hello`: version, seat token, name | `view`: everything this player may see right now |
| `start` (host) | `refused`: why a guess or a click did not work, to the sender only |
| `guess`: round, index, word | `end`: `gone`, `full`, `locked`, `removed`, `elsewhere`, `old` or `left`, then the connection closes |
| `next` (host, during the reveal) | |
| `remove` (host): the seat | |
| `lock` (host): on or off | |
| `leave` | |

Later: `configure` for the host.

- **One full view after every change.** A view is about 2 KB for eight players, and outgoing messages are free. There are no small updates to lose or to apply in the wrong order.
- **Sending twice is safe.** A guess is identified by round and index, so a repeat gets the same view again, costs no write and is not announced.
- **The clock:** every view carries the deadline and the server's time. The browser shows the difference and never decides.
- **Reconnecting:** wait 0.5, 1, 2, 4, then 8 seconds with a little randomness, or at once when the tab or the network comes back. The browser sends `ping` every 50 seconds, which the platform answers without waking the room, and along with a message if the room has been quiet for 10 seconds. Without a sign for 150 seconds the room takes someone for gone.
- **Nothing secret is sent early.** While a round runs, others are a guess count, and colors once the viewer has finished. The answer, the puzzle number and the letters come with the reveal. Tests check this in the rules and over a real connection.
- **Versions:** `hello` carries `ROOM_PROTOCOL`. An old tab is asked to reload.

**Rooms of 2048** speak the same way, with types in `packages/core/src/2048/room-view.ts` and a protocol number of their own. In place of `guess` they have:

| From the browser | Means |
| --- | --- |
| `moves`: `round`, `from`, `score`, `moves` | Up to 500 moves that go on from this number of moves and this score. Otherwise the answer is `behind` |
| `watch`: `on` | Only watch, or play, from the next round on |
| `end` | The host ends a round that nobody moves in any more |

## Inside the room object

1. Connections use the [sleeping WebSocket mode](https://developers.cloudflare.com/durable-objects/best-practices/websockets/), with the seat number attached to each.
2. The whole state is one stored value. Each event reads it, calls `step`, stores it, then sends the views. Nothing stays in memory, so a restart loses nothing.
3. One alarm is set for the next moment the clock matters, from `nextAlarm`. Alarms can fire twice, and `step` with nothing due changes nothing.
4. At each alarm, a player whose tab has not pinged for two and a half minutes is marked as gone.
5. Words are drawn with a secure random source when the game starts, from unique words that the room has not used.
6. A room erases itself at once when everyone has pressed "Leave", one minute after the last connection dropped, or three in the lobby.
7. The Worker puts the account from the session into the header `x-room-account`, and overwrites whatever a browser sends under that name.
8. `tell` compares `presence` with what the database was told last (`told`), and writes only a difference. Writes stand in a queue, so an older one never lands last. After a failed write `told` is null, and the next event writes again.
9. When a game reaches its results, `tally` says which accounts get a game and a win added to `players`.

## Setting up and deploying

[DEPLOYMENT.md](../DEPLOYMENT.md) has the steps for the first deploy, releases, backups and the off switch. Later phases add:

- **Staging:** a second database and [Cloudflare Previews](https://developers.cloudflare.com/workers/configuration/previews/), because Workers with Durable Objects do not get the usual per-version address.
- **Launch:** the domain and terms of use.

## Adding a feature later

| Later feature | What changes | What stays |
| --- | --- | --- |
| New word pack or custom puzzle | One new source file and a new pack name | Marking, rooms, stats |
| Six-letter words | Word length becomes a setting in `core`, and the length check on answers is relaxed | Room flow, accounts |
| New room mode | One new rule set inside the pure room function | Connections, storage |
| New statistic | One function over a player's results | Tables |
| New theme | One set of color values | Every component |
| Android or iPhone app | A wrapper, or a native screen over the same API | API, rules, database |

Each unfinished feature sits behind a row in `switches`, so it can be merged early and shown to a few people first.

## Two-answer days

On four days some players saw an older word because the Times replaced it: #241 (February 15, 2022), #284 (March 30, 2022), #324 (May 9, 2022) and #325 (May 10, 2022). Store the replacement in `answer` and the older word in `older_answer`. [This list](https://pastwordlewords.com/) shows both words for each day (spoilers).
