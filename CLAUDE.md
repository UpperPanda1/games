# CLAUDE.md

Read this first in every session. It holds the facts, decisions and rules that are easy to get wrong. The detail lives in `docs/`.

## What this is

A public website where anyone can play every past Wordle puzzle, keep a record, compare with friends, and play live rooms on past puzzles or dictionary words. Dark mode by default, no account needed to play. The word game stands at `/words`, and the game 2048 at `/2048`, each like a site of its own, with the same accounts and friends. A landing page at `/` leads to both.

It is independent and unofficial. The New York Times owns the Wordle trademark.

## Current state

- **Phase:** 0, 1, 2, 5, 6, 7 and 8 are built and tested, and phase 3 in part: a fuller puzzle screen, accounts with a username and a password, host controls, and friends with a leaderboard (once phase 4). What is left for rooms is in the checklist below.
- **Works now:** a landing page to choose a game. The word game opens on the latest puzzle, which shows as soon as the site has it. The calendar with filters, the solo game with a zoom for desktops, statistics with trend, first words and repeated letters, offline play, settings, live rooms from lobby to rematch, accounts with sync, export and deletion, friends with requests, live rooms and one leaderboard with six figures, the About and privacy pages, and the owner's page at `/admin`. 2048 with zoom, settings, statistics and its own leaderboard, rooms in four modes with watching and coming back after days, and a switch between the two games. A job on GitHub adds new days every hour. All of it runs locally with `pnpm dev`. The site is online at https://rgames.rsource.workers.dev.
- **Not there yet:** everything in `docs/phase-5.md` to `docs/phase-8.md` waits for the owner's release. It needs migrations now, before the new code: `pnpm live:backup`, `pnpm live:migrate`, then `pnpm live:release`. Turnstile has only been tested with a stand-in.
- **Next:** the owner releases, then phase 9 (launch), or what is left for word rooms, as the owner chooses.

Update this section in the same change that finishes a phase or moves the next step.

## Where to look

| You need | Read |
| --- | --- |
| Why something was decided, features, room rules, costs, phases | `docs/plan.md` |
| Screens, flows, colors, type, spacing, accessibility | `docs/design.md` |
| Tables, queries, API routes, room messages, deploy steps | `docs/build-reference.md` |
| Where things stand, known gaps, what waits for the owner | `HANDOFF.md` |
| A ready prompt that starts a new session | `PROMPT.md` |
| Putting the site online, releases, backups, the off switch | `DEPLOYMENT.md` |
| What a finished phase decided, measured and left open | `docs/phase-0.md`, `docs/phase-1.md`, `docs/phase-2.md`, `docs/phase-5.md`, `docs/phase-6.md` (2048), `docs/phase-7.md` (its rooms), `docs/phase-8.md` (landing page, addresses, speed and battery). `docs/phase-3.md` is under way |
| How the screens look now | the `screens` branch, renewed by every push to `main` |

Read only the section you need. If code and docs disagree, find out which is right, then fix both in one change. When a phase ends, bring `HANDOFF.md` and `PROMPT.md` up to date.

## Rules that must not be broken

1. **Never commit secrets.** Everything else may be committed, the past answers in `data/puzzles.csv` included. Use `wrangler secret put` for deployed values and `.dev.vars` locally. Both `.dev.vars*` and `.env*` stay out of git.
2. **Never collect data from nytimes.com by script,** and never add code that calls its private endpoints. New days come from two public lists on GitHub (`data/scripts/public-lists.ts`), or are typed in on the admin page. Add no other source without asking.
3. **Never put "Wordle" or a near spelling in the site name, domain, package names or logo.** Use it only to describe the archive. Never copy the Times' code, artwork, wording or accepted-word list. The tile colors are an exception that the owner chose on December 31, 2026, see "Decisions already made".
4. **Never send a room's answer, puzzle number or date to a browser before the reveal.** This includes logs, errors and analytics.
5. **Never trust a score, a status or a time from the browser.** The server works them out from the guesses and its own clock.
6. **Never decide what a player may see anywhere but in `viewFor`** (`packages/core/src/room-view.ts`) and `viewFor2048` (`2048/room-view.ts`). Everything a room sends goes through it.
7. **Never edit a migration that has been applied.** Add a new one.
8. **Never skip, delete or loosen a test to get a green run.** Fix the cause, or say why the test is wrong.
9. **Never run a `live:` command, touch the live database or deploy** unless the owner asked for that exact step.

## Ask the owner first

- Choosing the site name or domain, or anything that costs money.
- Changing a decision in the next section.
- Adding a runtime dependency, an outside service, tracking or ads.
- Deleting data, or a migration that drops or rewrites a column.
- Changing scoring, streak, merge or room rules, since players notice.

For smaller choices, pick the option that fits this file, say which one, and carry on.

## Decisions already made

| Topic | Decision |
| --- | --- |
| Hosting | One Cloudflare Worker with static files, D1 and Durable Objects. Not Pages, which cannot create a Durable Object. Page loads are free either way |
| Front end | React single-page app with Vite. No server rendering |
| API | Hono on one Worker. `/api/*` reaches the Worker, and so does the first visit to an address like `/words/play/past/5` (`pages.ts`). Later page loads come from the service worker |
| Rooms | One Durable Object per room, sleeping WebSockets, alarms for every deadline. After each change every player gets one full view, never a small update |
| Database | D1 with hand-written SQL migrations, because the tables use `WITHOUT ROWID` and checks that Drizzle cannot generate |
| Packs | Every answer of a pack sits in one `packs` row, rebuilt from `puzzles` by `REBUILD_PACK` after each change. Only rooms cut it by date |
| Solo games | Local storage, one key per puzzle (`game:past:1062`), read once and kept in memory. The guesses decide whether a game is finished, not the saved time |
| Offline | A hand-written service worker keeps the files of one build. The app itself keeps the pack, so the off switch can erase it. An update waits until the player taps Reload |
| Owner's page | One secret, `ADMIN_KEY`, sent with each request. Without the secret the routes answer 404. An owner account could replace it later |
| Pages that are not files | The Worker answers them with `index.html`, and a missing file with 404 (`src/pages.ts`). Cloudflare's own fallback would answer a missing script with a page |
| Sign-in | A username and a password, nothing else, by the owner's choice of December 31, 2026. No email address, so no reset. Better Auth looks after sessions, and its own routes stay closed. `accounts.ts` holds the site's routes and limits. Guests have no account on the server |
| First page | `/` is the landing page with one icon for each game, by the owner's choice of January 2, 2027. It asks the server for nothing. `/words` leads to the newest puzzle |
| Old addresses | The word game stood at the top of the site until phase 8. `MOVED` in `routes.tsx` leads every old address to the same page under `/words`. Never drop one: people have links |
| Room history | None, by the owner's choice. A word room and a time game are deleted when everyone has gone. A game of 2048 without a clock stays 7 days after the last visit, its results 1 day. After that only two numbers for each account remain, for each game: games in rooms, and wins |
| Two kinds of rooms | `Room` and `Room2048` are classes of their own on the shell `LiveRoom`. Codes of 6 letters are word rooms, of 7 are 2048 (`gameOfCode`), so a code alone leads to the right game |
| Friends | One row in `friends` for what one player wants with another. Both `yes` means friends, `no` turns down for good. Asking and accepting are the same write |
| Leaderboards | `tallies` holds each player's figures with the `rev` of the games they count. `GET /friends` counts again only when that has moved. Never add to a tally when a game is saved |
| Rooms of friends | Each room writes who is in it to D1 when that changes. Nobody asks the room objects, because that would wake them |
| Passwords | The browser runs the slow hash (`apps/web/src/lib/password.ts`), because the server has 10 ms. The server stores a salted HMAC of the result (`apps/api/src/passwords.ts`) and never sees the password |
| Two games | The address decides which one is open, and nothing else. The word game stands under `/words`, 2048 under `/2048`. The landing page and `/admin` belong to neither. Pages that both have are the same component, and their links go through `GameLink` or `useGame().at`, or they lead into the other game |
| 2048 | The browser sends the number of the game and its moves, and the server plays them again. Moves are kept while a game is open, then only the result. Tiles follow from the number of the game. Changing how (`scatter`, `addTile`) would void every open game |
| Sync | Only through an account, by one route for each game: `POST /api/sync/past` (and `/2048`) sends what changed here and returns what changed elsewhere. A revision that rises with every write of a player says what is new, never a time |
| Solo guesses | Checked in the browser for speed and offline play, then checked again by the server on save |
| Puzzle source | The database, after the first load. Handed out by `GET /api/packs/:pack`, which checks the on/off switch |
| Order of work | Archive, accounts, rooms, friends, analytics, 2048, its rooms, landing page, launch |
| Battery | A page that nobody touches does nothing: no timer, no frame, no request. A clock wakes the page once a second, a room sends a sign of life every 50 seconds. Tiles move by `translate` in lengths, never in percent. `e2e/speed.spec.ts` holds this |
| Tile colors | Green `#538d4e`, yellow `#b59f3b` and gray `#3a3a3c` by default, blue and orange as a choice. The owner gave these values. They are close to Wordle's own, so to go back, put `blue` first under `palette` in `settings.ts` |
| Left out | Chat, ads, badges, coins, native apps, an answer list page |

## Layout

```
apps/web              React app, and the build for everything
  src/app             Frame, games.ts (which game is open), switch, routes, theme.css with every design token
  src/home            Landing page
  src/archive         Calendar and jump box
  src/play            Solo game
  src/stats           Track record of this device, and its trend
  src/2048            The game 2048: board, input, statistics, leaderboard, and its rooms in room/
  src/about           About page and report form
  src/account         Sign-in and account page
  src/privacy         Privacy page
  src/admin           The owner's page
  src/friends         Friends, rooms, leaderboard
  src/room            Word rooms, and what both kinds share: entry, invitation, people, clock, room-socket.ts
  src/ui              Board, keyboard, zoom, typing, buttons, dialog
  src/lib             Saved games and pack, settings, requests, updates
  sw, precache.ts     Service worker, and the build step that lists its files
apps/api              Worker: routes and live rooms
  src/admin.ts        The owner's routes and reports
  src/accounts.ts     Sign-in, account, export, deletion. auth.ts sets up the library
  src/sync.ts         Saves and returns games. sync-2048.ts does it for 2048
  src/board-2048.ts   Leaderboard of 2048
  src/friends.ts      Friends and their figures
  src/room-presence.ts  What a room tells the database
  src/live-room.ts    Durable Object shell of every room: storage, sockets, alarm. No rules here
  src/room.ts         Word rooms. room-2048.ts those of 2048
  src/open-2048.ts    Games without a clock that players can come back to
  migrations          SQL, applied in order
  wrangler.jsonc      Every Cloudflare setting
packages/core         Pure rules: mark, game, score, dates, stats, analysis, sync, pack, friends, room, room-view, room-people (seats and host, for both games), and 2048/
data                  puzzles.csv, word lists, ATTRIBUTION.md, checks, scripts (add-days.ts runs on GitHub)
e2e                   Playwright tests
scripts               Local keys
docs                  Plan, design, build reference
```

**Dependency direction:** `web` and `api` may import `core`, never each other. `core` imports nothing from the project and no platform code: no React, no Workers types, no `fetch`, no `Date.now()`, no `Math.random()`. Pass time and randomness in.

## Commands

| Command | Does |
| --- | --- |
| `pnpm install` | First step. Node 22.22 or newer, pnpm 10 |
| `pnpm dev` | Fills the local database, then runs the site, Worker and rooms, at http://localhost:5173 |
| `pnpm check` | Biome, then `tsc` across the workspace. `pnpm fix` repairs what it can |
| `pnpm test` | Every unit, Worker and screen test, in under half a minute. `pnpm test <path>` runs one file, `--project core`, `data`, `api` or `web` one part |
| `pnpm e2e` | Builds, then Playwright at 360 px and 1280 px. Needs `pnpm exec playwright install chromium` once |
| `OTHER_BROWSERS=1 pnpm e2e` | The same in the engines of Safari and Firefox. Needs `pnpm exec playwright install webkit firefox` once |
| `pnpm db:new <name>` | Makes an empty migration |
| `pnpm db:migrate`, `pnpm db:seed` | Applies migrations, loads `data/puzzles.csv`. Both local, both safe to repeat |
| `pnpm data:check` | Checks the puzzle file and the word lists |
| `pnpm build` | Browser files and Worker in `apps/web/dist` |
| `pnpm live:release`, `live:migrate`, `live:seed`, `live:backup` | Act on the live site. Only when the owner asks for that step |

Run `pnpm check && pnpm test` before every commit. Run `pnpm e2e` when a screen or flow changed. GitHub runs all of them on every push, the other engines too. If you cannot run a browser, push and read the result there, then look at the `screens` branch.

## Domain facts

**Puzzles**

- A puzzle is identified by `(pack, no)`, never by its word. Words repeat: the first repeat is #1689.
- For the `past` pack, day = June 19, 2021 + `no` days. So #0 is 2021-06-19 and #1689 is 2026-02-02. Use calendar dates, not local timestamps.
- On #241, #284, #324 and #325 some players saw an older word. It is in `older_answer` and does not count as a win.
- A day can be added once it has begun somewhere on Earth, 10:00 UTC the day before (`begunCount` in `dates.ts`). From then on everyone gets it, by the owner's choice of January 1, 2027. Nothing waits for a clock.
- Two things still go by days that have ended everywhere, 12:00 UTC the next day (`endedCount`): rooms draw no newer puzzle, because a player may have it still to play, and `/admin` calls a day due only then.
- `.github/workflows/add-days.yml` adds days every hour from whichever public list has the next one. The lists know a day's word only after that day, so the job is a day behind. To show today's puzzle today, add it on `/admin`.
- `data/puzzles.csv` ends at #2020 (December 30, 2026). Later days are only in the live database. Corrections go into the file too, because `db:seed` and `live:seed` write the file's words back.
- An answer is always an accepted guess, even when it is missing from the word list. In a room only the server can judge that, so the browser checks nothing but the length.

**Marking a guess:** two passes. First mark letters in the right place, then give out the remaining letters from left to right. One pass gets repeated letters wrong. See `packages/core/src/mark.ts`.

**Scores**

- Solo: a win in `g` guesses earns `7 - g` points, a loss 0. In averages a loss counts as 7.
- Weekly board: only the first 10 finished puzzles per UTC day earn points, by the time the server first got the finished game (`received_at`, which a later copy does not change). Imported games earn none. Weeks start on Monday, 0:00 UTC.
- Room round: `(7 - g) * 100` plus 0 to 99 for the share of time left. Fewer guesses must always beat speed.

**Two copies of one game** (one account, two devices)

- `replaces` in `packages/core/src/sync.ts` and `SAVE_GAMES` in `apps/api/src/sync.ts` hold the same rule. Change both, and the test that compares them.
- Finished beats in progress. Between two finished games, the earlier finish wins, then fewer guesses, then the alphabet.
- Between two games in progress, the longer one wins if it continues the other. Otherwise the copy that reached the server first stays.
- The server's answer is final for every game in the request. Only a game that went on in the meantime is sent again. Without that rule a corrected word makes the sync run forever.
- `settle` works out the state of a sent game from its guesses. It corrects and never refuses, or the browser would send the same game forever.
- Games of a guest are `game:past:N` in local storage, those of an account `game@ID:past:N`. They move only when the player asks.

**2048**

- `replaces2048` in `packages/core/src/2048/sync.ts` and `SAVE_2048` in `apps/api/src/sync-2048.ts` hold the same rule, and so do `counts2048` and `COUNT_2048` (`board-2048.ts`). Change both, and the tests that compare them.
- What is over stays. Otherwise more moves win, and with equal moves the game that has ended.
- A game counts when it is over, or was put away with a tile of 128 or more. Averages need 10 games.
- Games of a guest are `2048:ID` in local storage, those of an account `2048@ACCOUNT:ID`. An open game goes to the server once in a run of the sync, because it changes several times a second.
- A level is the power of two: 11 is the tile of 2048.

**Statistics** come from `packages/core/src/stats.ts`, and the average over time, first words, repeated letters and words left from `analysis.ts`. Both run in the browser only. A day streak counts the player's own calendar days and survives until the end of the next day. A win streak follows the order of finishing.

**Rooms**

- This part is about word rooms. Seats, host, lock and removal are the same in 2048 (`room-people.ts`).
- A room goes at once when everyone has pressed "Leave", one minute after the last connection dropped, or three in the lobby.
- The account in a room comes from the session, through a header that the Worker sets. It holds the seat before the browser's token does.
- Someone removed is known by token and account. A lock keeps new people out, never someone with a seat.
- A game counts for the leaderboard if at least two accounts played it to its end.
- States: lobby, countdown, playing, reveal, results. The server alone moves between them.
- A round ends when every player who is not marked away has finished, or at the deadline. An empty room never ends a round early, or it would race through them all.
- While playing, others see only a guess count. Their colors show once the viewer has finished, letters at the reveal.
- A guess is identified by round and index, so sending it twice returns the first reply.
- The word pool never drops below 200, and holds each word once.
- `step` first settles everything the clock has made due, then applies the event. So a guess after the deadline is late even if the alarm has not fired.

**Rooms of 2048** (`packages/core/src/2048/room.ts`)

- Modes: race to a tile, best score in time, same number of moves, long game until one or all are stuck. All but the one with a time are "patient": they wait for days.
- Every board has its own number. It goes to its player and to watchers, never to someone who still plays, and never before its round.
- The browser plays ahead and sends lots: `from`, `score`, `moves`. The room takes a lot only if both fit its copy. `own-board.ts` compares after each answer, and the room's board counts.
- A round that the score decides has 2.5 seconds (`closing`) for lots on their way. A race ends at once.
- Giving up never wins. Whoever did not play the last round to its end ranks below those who did.
- The host may end a round once no open board has moved for 10 minutes, a day in a long game or for a stand-in. It goes by moves, not by connections. A stand-in cannot remove anyone with a board.
- `open_2048` lists who can come back. Rows of those who left stay as `gone`, so that deleting an account finds every room with the name.

## Coding practices

**TypeScript**

- `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` on. No `any`, no `!`, no `@ts-ignore`. Use `unknown` and narrow it.
- Model states as tagged unions, and make `switch` statements exhaustive with a `never` check.
- Check everything from outside with Zod at the edge: requests, room messages, local storage, environment. Inside, trust the types.
- Share request, response and message types from one place. Do not write the same shape twice.
- Named exports only. Files in `kebab-case`, components in `PascalCase`, everything else in `camelCase`.
- Prefer small pure functions. Split a file when it does two jobs, not at a line count.
- Comments explain why, not what. No commented-out code. A `TODO` needs a reason and a phase.

**React**

- Server data goes through TanStack Query. Game state uses a reducer from `core`. No global store until two distant screens need the same local state.
- Work values out while rendering. Use an effect only to talk to something outside React, and always clean it up.
- Every screen handles loading, empty, offline and error.

**Styling**

- CSS modules with the tokens in `docs/design.md`. No raw hex values, font sizes or spacing in components.
- No gradients, glow, blurred glass, confetti, emoji or decorative icons. Use `controls.panel` for parts that belong together, with `data-accent` on the one that matters now. Tiles are the ornament of this site. See "Keeping it plain" in `docs/design.md`.
- Color is never the only signal, with one exception that the owner chose: right and near are both solid by default, in green and yellow. The outline in the settings is the way to tell them apart without color, so keep it working.
- The game fills the window exactly. `--key` in `theme.css` sets the keys, and `--around` in `play.module.css` and `room.module.css` lists every pixel that is not board. Change a height there and `--around` has to follow, or the page scrolls. 2048 has its own in `2048/play.module.css`, and the same number stands in `play.tsx` for its zoom. Its rooms have a third one in `2048/room/room.module.css` and `room.tsx`. `--zoom` multiplies only the largest size of tiles, keys and keyboard, so they never outgrow the window. `checkFit` in `e2e/helpers.ts` catches it.

**API and database**

- Each route checks, in this order: input, session, permission, limit. Every query is limited to the signed-in user or an accepted friend.
- Errors return `{ error: { code, message } }` with the right status. Never leak stack traces, SQL or, when signing in, whether a username exists.
- Always bind values, never build SQL from strings. D1 allows 100 bound values per query, so send lists as one JSON value.
- Group related writes with `db.batch()`. Look at the query plan for anything on a hot path, and avoid full scans.
- Migrations add first and remove in a later release, so the running version keeps working.

**Durable Objects**

- `src/live-room.ts` reads the state, calls `step`, saves, then sends. Save before replying. It keeps nothing in memory between messages.
- An event that changed nothing must cost no write, but a new connection always gets its first view.
- Use alarms, never `setTimeout` or `setInterval`, because a running timer stops the room from sleeping and costs money. Alarms can fire twice, so check the state first.
- Memory can vanish at any time. Rebuild from storage when the object wakes.

**Text on screen:** plain and short, with no exclamation marks. "Not in the word list", "Solved in 4", "Room is full".

## Testing

- `core`: unit tests for every rule and edge case. Write the test first when fixing a bug.
- `api`: run against real local D1 and Durable Objects, not mocks. For each route test the owner, a friend, a stranger and nobody signed in.
- Rooms: simulate dropping, returning, sending twice, sending late and everyone leaving. One test must assert that no message before the reveal contains the answer, number or date.
- Screens: Playwright at 360 px and 1280 px, plus an automated accessibility check, in Chromium, WebKit and Firefox.
- Speed: `e2e/speed.spec.ts` plays on a processor four times slower. It prints times, which differ from run to run, and holds counts, which do not.
- Use made-up answers for fixtures in unit tests, so that a data fix never breaks a rule test. `data/data.test.ts` is the place that checks the real file.
- Component tests drive `LocalRoom` in `apps/web/test/room.test.tsx`: the real rules without a network. Use it for new room screens.

**A change is done when** checks and tests pass, new behavior has a test, it works by keyboard and at 360 px, both themes were looked at, and docs match. Report what was run and what was not.

## Limits to design for

- Free plan each day: 100,000 Worker requests, 100,000 D1 rows written, 5 million rows read, 13,000 GB-seconds of rooms.
- 10 ms of processor time per request on the free plan. Keep heavy work in the browser or in batches.
- About 10 row writes per finished game. Save an unfinished game when the page is hidden, not after every guess.
- D1 databases stop at 500 MB on the free plan and 10 GB on paid.

## Git

- Commit and push as you go. Small changes may go straight to `main` once `pnpm check && pnpm test` pass. Use a branch named `feat/…` or `fix/…` for work that leaves the site broken for a while, and open a pull request only when the owner asks.
- Commit messages follow Conventional Commits, for example `feat(core): mark repeated letters`. One purpose per commit.
- After a push, check that GitHub's checks are green. Fix a red `main` before anything else.
- Do not mix refactoring with a feature, and do not touch unrelated files.
- Never edit the `screens` branch by hand. The checks replace it on every push.

## How to run a session

1. Read this file, check `git status` and the recent commits, and find the current phase in `docs/plan.md`, section 12.
2. Say in a few lines what you will change and how you will check it. Take the smallest step that leaves the project working.
3. Read the code around a change before editing, and follow the patterns already there.
4. Check outside facts (prices, limits, library APIs) in current documentation. Do not rely on memory for them.
5. Before finishing, run the checks, update "Current state", and list anything not verified.

## Things that will trip you up

- **License:** the repository is GPL-3.0. A new dependency or data file needs a compatible license. Word-frequency data is CC BY-SA 4.0, so credit it in `data/ATTRIBUTION.md`.
- **Cloudflare Vite plugin:** stay on version 1. Version 2 came out on December 8, 2026. It ignores `wrangler.jsonc` and needs the new `cf` command, and the test plugin still reads `wrangler.jsonc`.
- **Test plugin:** it is `@cloudflare/vitest-plugin`, the new name of `vitest-pool-workers`, and it works with Vitest 5. Tests in one file share storage.
- **Node:** use 22.22 or newer, the lowest version React Router 8 accepts.
- **Router import:** take `RouterProvider` from `react-router/dom`. The one from `react-router` ignores `flushSync`, which breaks the arrow keys in the calendar.
- **Local owner's key:** `pnpm local:key` copies `apps/api/.dev.vars.example` to `.dev.vars`. The build needs that file to be there before it runs, or `/admin` answers 404.
- **Security policy:** `apps/web/public/_headers` allows only files from the site itself. Inline scripts and `data:` fonts are blocked, which is why the build inlines nothing.
- **Focus after a click:** a clicked button keeps the focus, so the next Enter presses it again. On the game screen, buttons that stay on screen need `onPointerDown` with `preventDefault`.
- **Changed defaults:** `changeSettings` saves every setting at once, so a browser holds the old default as if the player had chosen it. To change a default, rename the setting, as `tiles` became `near`.
- **The way back in the settings:** it reads `history.state.idx`, which React Router writes but does not document. Tests with a real history guard it. A plain `#hash` link would add an entry without it.
- **Length of the reveal:** it stands in `board.module.css` and in `use-guess-entry.ts`. A browser test compares both.
- **Query errors:** TanStack Query sets `isError` when a refresh fails although the data is still there. Use `problem` from `usePack`, which is set only when there is nothing to play with.
- **Service worker cache:** look files up with `ignoreVary`. The preview server sends `Vary: Origin`, which hides every script from the cache, and the site fails offline only.
- **Missing scripts:** an old tab asks for files that a new release has removed. Importing the same address again fails forever, so offer a page reload instead.
- **Clean-up in tests:** `saveGame` keeps games in memory. After clearing local storage, send a `storage` event with key `null`.
- **Old servers:** if a check of the preview gives yesterday's answer, look for a preview that is still running on port 4173.
- **Room connections:** a browser cannot read why a WebSocket was refused. To give a reason, accept it, send `end`, then close.
- **Better Auth:** it knows people by address only, so a username is stored as `ana@name.invalid`. It makes an account and changes a password in several steps that can stop halfway, because D1 has no transactions for it. So `accounts.ts` makes accounts in one batch, and ends all other sessions again after a new password. Its check of the tables is off because it costs 13 queries on every new server. The tests run it against the real migrations.
- **Setting the database back:** a browser may then know a later revision than the server. The server answers with its lower one, and the browser sends again whatever is missing. Never answer with a revision below the asked one for another reason.
- **One sync at a time:** `syncGames` returns the run that is under way, unless the account has changed. Then the next one waits for it.
- **Promises kept from failure:** when a shared promise can fail at once, clear it in its own `catch`, not in the callback. The assignment comes after the callback and would keep the failed one.
- **Limits in tests:** local requests have no address, so all share one. Browser tests give each device a `cf-connecting-ip` of its own.
- **The key of a password** depends on the 600,000 rounds, the salt `games:` plus the username, and the text form NFKC. Change any of them and nobody can sign in. A test holds a known value.
- **D1 counts rows that a query touches,** those of temporary tables too. Look at `meta.rows_read` in a test (`READ_GAMES`, `READ_CHANGED`), not only at the time. `+column` keeps SQLite from choosing an index by it.
- **`json_each` has a column `id`.** Joined with another table, write `user.id`, or SQLite calls it ambiguous.
- **A WebSocket answer cannot take a cookie:** Hono would copy the response and lose the socket. So `accountOf` reads the session without renewing it.
- **State of an open room:** a room that lives through a release has a state without new fields. `read()` in `room.ts` fills them in. A room of 2048 can live through several releases, so a new field there needs the same, and a change to `scatter` or to a mode would break games under way. Raise `ROOM_PROTOCOL` or `ROOM_PROTOCOL_2048` when an old tab could not understand the new messages.
- **Hidden text in a row that scrolls:** `sr-only` is positioned, so without `position: relative` on the row it makes the whole page wider.
- **A heading with a role:** `role="status"` on an `h2` takes the heading away. Put it on a box around it.
- **A new Durable Object class** gets a new tag under `migrations` in `wrangler.jsonc`. A release cannot be rolled back past one.
- **Previews:** Workers with Durable Objects do not get per-version addresses. Use Cloudflare Previews with the staging database.
- **Cloudflare Access:** its Worker-level policies block WebSockets. Use a hostname-based one if staging needs protecting.
- **Word lists:** never edit `easy`, `normal`, `spicy` or `accepted` by hand. Change `blocked.txt` or `allow.txt`, run `data/scripts/build_words.py`, and read the difference.
- **Openers:** common openers such as "salet" and "soare" are missing from the open lists. `openers.txt` adds them, and a test fails if one is refused.

- **The hourly job:** it needs the repository variable `SITE_URL` and the secret `ADMIN_KEY`. Runs can be late or dropped, which the next one makes up for. GitHub switches schedules off after 60 days without activity in the repository.
- **Saved lists of days:** a browser asks for a newer pack when its copy is over 5 minutes old, and every 15 minutes while a page stays open. The first page always asks. A link to a newer day asks the server once more before it says that there is no such puzzle (`play.tsx`), and a change on `/admin` renews it (`refreshPack`).

## Phase 3 checklist

- [x] Part 2: accounts with a username and a password
- [x] Part 1: a bigger board and keyboard, previous, random and next, a slower reveal, a way back from the settings (`docs/phase-3.md`)
- [x] Part 3: host controls, a seat for the account, friends, leaderboards, the latest puzzle first (`docs/phase-3.md`)
- [ ] The other room rules of the plan, listed in `HANDOFF.md` under "What is left for rooms"
- [ ] Limits and Turnstile for making rooms
- [ ] 50 rooms of 8 simulated players with drops, checked for correct scores
- [ ] On a real deploy: processor time of sign-in, sync and room messages

## Open questions for the owner

Site name (the working title is in `apps/web/src/site.ts` and `index.html`). Where most players are, which sets the database location. Whether search engines may index the site after launch.
