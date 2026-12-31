# Build reference

This file holds what a developer needs open while building. The tables and queries below were run in SQLite, the engine behind D1, on made-up data, after the changes from the second review. The rest is design, not tested code.

## Stack

| Part            | Choice                                                | Why                                                                                      |
| --------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Language        | TypeScript everywhere                                 | One set of rules shared by browser, API and rooms                                        |
| Interface       | React, Vite, React Router, TanStack Query             | Well known, quick to build, no server rendering needed                                   |
| Styling         | CSS modules with the design tokens as CSS variables   | Themes switch by changing variables, no component kit to fight                           |
| Checks          | Biome for formatting and linting, `tsc` for types     | One fast tool, one config                                                                |
| Offline         | Service worker by Workbox, IndexedDB by `idb`         | Saves games and the word files on the device                                             |
| API             | Hono on Workers, Zod for input checks                 | Small, typed, runs natively on Workers                                                   |
| Database access | Drizzle with D1 migrations                            | Typed queries, plain SQL when needed                                                     |
| Sign-in         | Better Auth with Google, email code and guest plugins | Guests can be [linked to a real account](https://better-auth.com/docs/plugins/anonymous) |
| Tests           | Vitest 4 with the Workers pool, Playwright            | Tests run against real local D1 and room objects                                         |

Email codes and Google avoid password hashing, which is likely to exceed the free plan's 10 ms of processor time per request.

## Folders

```
apps/web            React app: archive, play, rooms, stats, friends, settings
apps/api            Worker: routes, sign-in, sync, admin, scheduled jobs
  src/room.ts       Durable Object shell: storage, sockets, alarm
packages/core       Pure rules, no platform code
  mark.ts           tile marking and hard mode
  score.ts          points, averages, streaks
  merge.ts          sync rules
  room.ts           (state, event) -> { state, messages, nextAlarm }
  sources/          past.ts, dictionary.ts, later custom.ts
packages/db         tables, migrations, queries
data                word lists, blocked.txt, allow.txt, ATTRIBUTION.md, scripts
private             puzzles.csv for the first load (must be in .gitignore)
e2e                 Playwright tests and the room load test
```

## Tile marking

Mark exact matches first, then hand out the letters that are left. Marking in one pass gets repeated letters wrong.

```ts
export type Mark = 'right' | 'near' | 'absent'

export function mark(guess: string, answer: string): Mark[] {
  const out: Mark[] = Array(5).fill('absent')
  const left: Record<string, number> = {}
  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) out[i] = 'right'
    else left[answer[i]] = (left[answer[i]] ?? 0) + 1
  }
  for (let i = 0; i < 5; i++) {
    if (out[i] !== 'right' && left[guess[i]] > 0) {
      out[i] = 'near'
      left[guess[i]]--
    }
  }
  return out
}
```

Test cases, worked out with the same method (R right, N near, dash absent):

| Guess | Answer | Result  |
| ----- | ------ | ------- |
| geese | elude  | `-N--R` |
| allow | llama  | `NRN--` |
| eerie | there  | `N-N-R` |
| sassy | glass  | `NN-R-` |
| crane | crane  | `RRRRR` |

**Hard mode:** every letter marked right must stay in place, and every letter marked near must appear again, as many times as it was revealed. It can only be switched on before the first guess.

## Database tables

Better Auth creates `user`, `session`, `account` and `verification`. These are the rest:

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
  day TEXT,
  answer TEXT NOT NULL CHECK (length(answer) = 5),
  alt_answer TEXT,                         -- the older word on two-answer days
  source_a TEXT NOT NULL, source_b TEXT,
  available_at INTEGER NOT NULL,
  PRIMARY KEY (pack, no), UNIQUE (pack, day)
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

Three small tables complete it: `invites` (a hashed token, its use, expiry and whether it has been used), `reports`, and `switches` (name and value, for the past-puzzle pack and unfinished features).

- `user_stats`, `puzzle_stats` and `weekly_points` are shortcuts. The first two must be rebuildable from `results`, which a script checks.
- `after_room` marks a solo game on a puzzle already seen in a room. It earns no points and stays out of averages.
- Linking a guest to an account deletes the guest by default. Move `room_players` rows to the new account first, inside the link callback.
- On deletion, set the name in `room_players` to "deleted player" before removing the user. The 90-day guest clean-up must do the same.
- Save an unfinished game when the page is hidden or after a pause, not after every guess. The cost estimate allows about 10 row writes for each finished game. Measure this in phase 2.

## Queries worth getting right

Upload many saved games at once. The list travels as one JSON value, because D1 allows [100 bound values](https://developers.cloudflare.com/d1/platform/limits/) per query:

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

Compare two friends on the puzzles both have finished:

```sql
SELECT count(*) AS shared, coalesce(sum(sx < sy), 0) AS wins,
       coalesce(sum(sy < sx), 0) AS losses, coalesce(sum(sx = sy), 0) AS draws,
       round(avg(sx - sy), 2) AS avg_gap
FROM (
  SELECT CASE x.status WHEN 'lost' THEN 7 ELSE x.n END AS sx,
         CASE y.status WHEN 'lost' THEN 7 ELSE y.n END AS sy
  FROM results x
  JOIN results y ON y.pack = x.pack AND y.puzzle_no = x.puzzle_no AND y.user_id = ?2
  WHERE x.user_id = ?1 AND x.pack = ?3
    AND x.status <> 'playing' AND y.status <> 'playing'
);
```

Both sides of that join use the primary key, so its cost follows one player's games, not the size of the site.

Friends board for one week, with ties sharing a place:

```sql
WITH circle(id) AS (
  SELECT ?1 UNION ALL SELECT b FROM friendships WHERE a = ?1
  UNION ALL SELECT a FROM friendships WHERE b = ?1)
SELECT p.user_id, p.points, p.finished,
       rank() OVER (ORDER BY p.points DESC) AS place
FROM circle CROSS JOIN weekly_points p ON p.week = ?2 AND p.user_id = circle.id;
```

Before adding points for a finished puzzle, count it. Above 10, it earns none:

```sql
INSERT INTO daily_scoring VALUES (?1, ?2, 1)
ON CONFLICT DO UPDATE SET finished = finished + 1 RETURNING finished;
```

## API

All routes start with `/api`. Every write needs a signed-in session or a guest session, and an origin check.

| Route                                                  | Does                                                | Who                         |
| ------------------------------------------------------ | --------------------------------------------------- | --------------------------- |
| `GET /packs/:pack`                                     | The encoded puzzles, or "switched off"              | Everyone                    |
| `GET /me`, `PATCH /me`                                 | Name, time zone, visibility, settings, stats totals | Self                        |
| `GET /results?since=`                                  | Results changed since a time                        | Self                        |
| `PUT /results/:pack/:no`                               | Save one game: guesses, hard, local day             | Signed in                   |
| `POST /results/import`                                 | Up to 200 saved games per call                      | Signed in                   |
| `GET /puzzles/:pack/:no/stats`                         | Site average, after 20 finishes                     | Everyone                    |
| `POST /invites`, `POST /invites/:token/accept`         | Make and accept a one-use friend link               | Signed in                   |
| `GET /friends`, `DELETE /friends/:id`                  | List, remove                                        | Signed in                   |
| `GET /friends/:id/compare`                             | Shared-puzzle comparison                            | Accepted friend             |
| `GET /boards/week`, `/boards/average`, `/boards/rooms` | Friends boards                                      | Signed in                   |
| `POST /rooms`                                          | Create a room, returns a code                       | Guest or signed in, limited |
| `GET /rooms/:code/socket`                              | Open the live connection                            | Guest or signed in          |
| `GET /rooms/history`                                   | Past rooms                                          | Self                        |
| `POST /reports`                                        | Report a name or a puzzle                           | Guest or signed in, limited |
| `GET /export`, `DELETE /me`                            | Data export, account deletion                       | Self, recent sign-in        |
| `POST /admin/puzzles`                                  | Add a day (typed twice, with its source)            | Admin only                  |
| `POST /admin/switches`                                 | Turn a pack or feature on or off                    | Admin only                  |
| `PATCH /admin/users/:id`                               | Rename or suspend                                   | Admin only                  |

`PUT /results/:pack/:no` uses the same merge rules as the import, and the reply returns the winning copy.

## Live room messages

| Browser sends                | Server sends                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------- |
| `hello` with seat token      | `snapshot`: the full state this player may see                                   |
| `configure` (host)           | `lobby`: settings and players changed                                            |
| `start` (host)               | `countdown`: start time                                                          |
| `guess`: round, index, word  | `marked`: colors for that guess, or `rejected` with a reason                     |
| `next` (host, during reveal) | `progress`: another player's guess count, plus their colors if you have finished |
| `remove`, `lock` (host)      | `round`: round number, deadline, server time                                     |
| `leave`                      | `reveal`: answer, puzzle number, all boards, points                              |
|                              | `results`, `closed`, `presence`, `error`                                         |

- **Sending twice is safe.** A guess is identified by round and index, so a repeat returns the first reply.
- **The clock:** the server sends the deadline and its own time. The browser shows the difference and never decides.
- **Reconnecting:** wait 0.5, 1, 2, 4, then 8 seconds with a little randomness. The first message back is always a full snapshot.
- **Nothing secret is sent early.** `progress` has no letters. `round` has no puzzle number. A test checks that no message before `reveal` contains the answer.
- **Versions:** each message carries a version number. An old tab is asked to reload after a deploy.

## Inside the room object

1. Accept connections with the [sleeping WebSocket mode](https://developers.cloudflare.com/durable-objects/best-practices/websockets/), and attach the seat number to each connection.
2. Write every change to the object's own storage before replying. A restart then loses nothing.
3. Set one alarm for the next deadline: countdown end, round end, reveal end, away mark, host change, or closing. Alarms can fire twice, so check the current state before acting.
4. When a round starts, write its end time. "Everyone has finished" must require at least one present player, or an empty room would race through its rounds.
5. Pick words with a secure random source when the game starts, after reducing the pool to unique words. For "skip finished puzzles", read signed-in players' results from the database. A guest's browser sends its own list, which is ignored if it would take the pool below the minimum.
6. At the end, write the room to D1 in one batch. If that fails, keep the result and retry by alarm. Clear the object's storage once it is saved.

## Setting up and deploying

1. Create a Cloudflare account. Turn on two-step sign-in there and on GitHub.
2. Create the databases: `npx wrangler d1 create puzzles --location apac`, and a second one for staging.
3. In `wrangler.jsonc`, bind D1, the room class (as a SQLite class), static files with single-page fallback, and the rate limiter. Route only `/api/*` to the Worker so page loads stay free.
4. Add secrets with `wrangler secret put`: session secret, Google client secret, Resend key, Turnstile key.
5. Create the Google sign-in client with the staging and live addresses.
6. On each pull request: types, unit tests and API tests, then a preview. Workers with Durable Objects do not get the usual per-version address, so use [Cloudflare Previews](https://developers.cloudflare.com/workers/configuration/previews/) with the staging database.
7. On merge: apply staging migrations, run Playwright, then the same for live. Database changes add first and remove in a later release, so the old version keeps working.
8. Load `private/puzzles.csv` once from a trusted machine, compare the row count and dates, then turn the pack on.
9. For launch, add the domain, the Resend mail records, security headers, privacy page and terms.
10. To undo a release, roll back the Worker version. To undo bad data, rewind D1 to a point in time.

## Adding a feature later

| Later feature                  | What changes                                                                        | What stays            |
| ------------------------------ | ----------------------------------------------------------------------------------- | --------------------- |
| New word pack or custom puzzle | One new source file and a new pack name                                             | Marking, rooms, stats |
| Six-letter words               | Word length becomes a setting in `core`, and the length check on answers is relaxed | Room flow, accounts   |
| New room mode                  | One new rule set inside the pure room function                                      | Connections, storage  |
| New statistic                  | One function over a player's results                                                | Tables                |
| New theme                      | One set of color values                                                             | Every component       |
| Android or iPhone app          | A wrapper, or a native screen over the same API                                     | API, rules, database  |

Each unfinished feature sits behind a row in `switches`, so it can be merged early and shown to a few people first.

## Two-answer days

On four days some players saw an older word because the Times replaced it: #241 (February 15, 2022), #284 (March 30, 2022), #324 (May 9, 2022) and #325 (May 10, 2022). Store the replacement in `answer` and the older word in `alt_answer`. [This list](https://pastwordlewords.com/) shows both words for each day (spoilers).
