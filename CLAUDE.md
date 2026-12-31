# CLAUDE.md

Read this first in every session. It holds the facts, decisions and rules that are easy to get wrong. The detail lives in `docs/`.

## What this is

A public website where anyone can play every past Wordle puzzle, keep a record, compare with friends, and play live rooms on past puzzles or dictionary words. Dark mode by default, no account needed to play.

It is independent and unofficial. The New York Times owns the Wordle trademark.

## Current state

- **Phase:** 0 is built and tested. Phase 1 (archive) is next.
- **Works now:** the calendar, the solo game saved in the browser, settings, and live rooms from lobby to rematch. All of it runs locally with `pnpm dev`.
- **Not there yet:** nothing is deployed. No accounts, offline mode, statistics, About page or admin page.
- **Next:** see "Phase 1 checklist" below.

Update this section in the same change that finishes a phase or moves the next step.

## Where to look

| You need | Read |
| --- | --- |
| Why something was decided, features, room rules, costs, phases | `docs/plan.md` |
| Screens, flows, colors, type, spacing, accessibility | `docs/design.md` |
| Tables, queries, API routes, room messages, deploy steps | `docs/build-reference.md` |
| What phase 0 decided, measured and left open | `docs/phase-0.md` |
| How the screens look now | the `screens` branch, renewed by every push to `main` |

Read only the section you need. If code and docs disagree, find out which is right, then fix both in one change.

## Rules that must not be broken

1. **Never commit secrets.** Everything else may be committed, the past answers in `data/puzzles.csv` included. Use `wrangler secret put` for deployed values and `.dev.vars` locally. Both `.dev.vars*` and `.env*` stay out of git.
2. **Never collect data from nytimes.com by script,** and never add code that calls its private endpoints. New days are typed in by a person on the admin page.
3. **Never put "Wordle" or a near spelling in the site name, domain, package names or logo.** Use it only to describe the archive. Never copy the Times' code, artwork, colors, wording or accepted-word list.
4. **Never send a room's answer, puzzle number or date to a browser before the reveal.** This includes logs, errors and analytics.
5. **Never trust a score, a status or a time from the browser.** The server works them out from the guesses and its own clock.
6. **Never decide what a player may see anywhere but in `viewFor`** (`packages/core/src/room-view.ts`). Everything a room sends goes through it.
7. **Never edit a migration that has been applied.** Add a new one.
8. **Never skip, delete or loosen a test to get a green run.** Fix the cause, or say why the test is wrong.
9. **Never run a command against the live database or deploy to live** unless the owner asked for that exact step.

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
| API | Hono on one Worker. Only `/api/*` reaches the Worker, so page loads stay free |
| Rooms | One Durable Object per room, sleeping WebSockets, alarms for every deadline. After each change every player gets one full view, never a small update |
| Database | D1 with hand-written SQL migrations, because the tables use `WITHOUT ROWID` and checks that Drizzle cannot generate. Drizzle comes with accounts in phase 2 if it still helps |
| Packs | Every answer of a pack sits in one `packs` row, rebuilt from `puzzles` by `REBUILD_PACK` after each change. The server cuts it by date |
| Solo games | Local storage, one key per puzzle (`game:past:1062`), read once and kept in memory |
| Sign-in | Better Auth: guest, Google, six-digit email code. No passwords |
| Solo guesses | Checked in the browser for speed and offline play, then checked again by the server on save |
| Puzzle source | The database, after the first load. Handed out by `GET /api/packs/:pack`, which checks the on/off switch |
| Order of work | Archive, accounts, rooms, friends, analytics, launch |
| Left out | Chat, ads, badges, coins, native apps, an answer list page |

## Layout

```
apps/web              React app, and the build for everything
  src/app             Frame, routes, theme.css with every design token
  src/archive         Calendar and jump box
  src/play            Solo game
  src/room            Room screens, and room-socket.ts for reconnecting
  src/ui              Board, keyboard, typing, buttons
  src/lib             Saved games, settings, requests
apps/api              Worker: routes and live rooms
  src/room.ts         Durable Object shell: storage, sockets, alarm. No rules here
  migrations          SQL, applied in order
  wrangler.jsonc      Every Cloudflare setting
packages/core         Pure rules: mark, game, score, dates, pack, room, room-view
data                  puzzles.csv, word lists, ATTRIBUTION.md, scripts, checks
e2e                   Playwright tests
docs                  Plan, design, build reference
```

**Dependency direction:** `web` and `api` may import `core`, never each other. `core` imports nothing from the project and no platform code: no React, no Workers types, no `fetch`, no `Date.now()`, no `Math.random()`. Pass time and randomness in.

## Commands

| Command | Does |
| --- | --- |
| `pnpm install` | First step. Node 22.22 or newer, pnpm 10 |
| `pnpm dev` | Fills the local database, then runs the site, Worker and rooms at http://localhost:5173 |
| `pnpm check` | Biome, then `tsc` across the workspace. `pnpm fix` repairs what it can |
| `pnpm test` | Every unit, Worker and screen test, in about 5 seconds. `pnpm test <path>` runs one file, `--project core`, `data`, `api` or `web` one part |
| `pnpm e2e` | Builds, then Playwright at 360 px and 1280 px. Needs `pnpm exec playwright install chromium` once |
| `pnpm db:new <name>` | Makes an empty migration |
| `pnpm db:migrate`, `pnpm db:seed` | Applies migrations, loads `data/puzzles.csv`. Both local, both safe to repeat |
| `pnpm data:check` | Checks the puzzle file and the word lists |
| `pnpm build` | Browser files and Worker in `apps/web/dist` |

Run `pnpm check && pnpm test` before every commit. Run `pnpm e2e` when a screen or flow changed. GitHub runs all three on every push. If you cannot run a browser, push and read the result there, then look at the `screens` branch.

## Domain facts

**Puzzles**

- A puzzle is identified by `(pack, no)`, never by its word. Words repeat: the first repeat is #1689.
- For the `past` pack, day = June 19, 2021 + `no` days. So #0 is 2021-06-19 and #1689 is 2026-02-02. Use calendar dates, not local timestamps.
- On #241, #284, #324 and #325 some players saw an older word. It is in `older_answer` and does not count as a win.
- A new day opens at 12:00 UTC on the following day, when that date has ended everywhere. `openCount` in `dates.ts` decides, so no job has to run.
- `data/puzzles.csv` ends at #2019 (December 29, 2026). Later days still have to be added, with a second source for each.

**Marking a guess:** two passes. First mark letters in the right place, then give out the remaining letters from left to right. One pass gets repeated letters wrong. See `packages/core/src/mark.ts`.

**Scores**

- Solo: a win in `g` guesses earns `7 - g` points, a loss 0. In averages a loss counts as 7.
- Weekly board: only the first 10 finished puzzles per UTC day earn points, by the day the server receives them. Imported games earn none.
- Room round: `(7 - g) * 100` plus 0 to 99 for the share of time left. Fewer guesses must always beat speed.

**Merging two devices**

- Finished beats in progress. Between two finished games, the earlier finish wins.
- Between two games in progress, the longer one wins if it continues the other. Otherwise the copy that reached the server first stays.
- Rebuild totals from `results` after a merge. Never add totals together.

**Rooms**

- States: lobby, countdown, playing, reveal, results. The server alone moves between them.
- A round ends when every player who is not marked away has finished, or at the deadline. An empty room never ends a round early, or it would race through them all.
- While playing, others see only a guess count. Their colors show once the viewer has finished, letters at the reveal.
- A guess is identified by round and index, so sending it twice returns the first reply.
- The word pool never drops below 200, and holds each word once.
- `step` first settles everything the clock has made due, then applies the event. So a guess after the deadline is late even if the alarm has not fired.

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
- No gradients, glow, blurred glass, confetti, emoji or decorative icons. Separate things with space and one thin line.
- Color is never the only signal. Right is a solid fill, near is an outline, absent is dim.

**API and database**

- Each route checks, in this order: input, session, permission, limit. Every query is limited to the signed-in user or an accepted friend.
- Errors return `{ error: { code, message } }` with the right status. Never leak stack traces, SQL or whether an email exists.
- Always bind values, never build SQL from strings. D1 allows 100 bound values per query, so send lists as one JSON value.
- Group related writes with `db.batch()`. Look at the query plan for anything on a hot path, and avoid full scans.
- Migrations add first and remove in a later release, so the running version keeps working.

**Durable Objects**

- `src/room.ts` reads the state, calls `step`, saves, then sends. Save before replying. It keeps nothing in memory between messages.
- An event that changed nothing must cost no write, but a new connection always gets its first view.
- Use alarms, never `setTimeout` or `setInterval`, because a running timer stops the room from sleeping and costs money. Alarms can fire twice, so check the state first.
- Memory can vanish at any time. Rebuild from storage when the object wakes.

**Text on screen:** plain and short, with no exclamation marks. "Not in the word list", "Solved in 4", "Room is full".

## Testing

- `core`: unit tests for every rule and edge case. Write the test first when fixing a bug.
- `api`: run against real local D1 and Durable Objects, not mocks. For each route test the owner, a friend, a stranger and nobody signed in.
- Rooms: simulate dropping, returning, sending twice, sending late and everyone leaving. One test must assert that no message before the reveal contains the answer, number or date.
- Screens: Playwright at 360 px and 1280 px, plus an automated accessibility check.
- Use made-up answers for fixtures in unit tests, so that a data fix never breaks a rule test. `data/data.test.ts` is the place that checks the real file.
- Component tests drive `LocalRoom` in `apps/web/test/room.test.tsx`: the real rules without a network. Use it for new room screens.

**A change is done when** checks and tests pass, new behavior has a test, it works by keyboard and at 360 px, both themes were looked at, and docs match. Report what was run and what was not.

## Limits to design for

- Free plan each day: 100,000 Worker requests, 100,000 D1 rows written, 5 million rows read, 13,000 GB-seconds of rooms, 100 sign-in emails.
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
- **Security policy:** `apps/web/public/_headers` allows only files from the site itself. Inline scripts and `data:` fonts are blocked, which is why the build inlines nothing.
- **Focus after a click:** a clicked button keeps the focus, so the next Enter presses it again. On the game screen, buttons that stay on screen need `onPointerDown` with `preventDefault`.
- **Query errors:** TanStack Query sets `isError` when a refresh fails although the data is still there. Use `cannotPlay` for the pack.
- **Room connections:** a browser cannot read why a WebSocket was refused. To give a reason, accept it, send `end`, then close.
- **Guest accounts:** Better Auth deletes the guest when it is linked to a real account. Move room history inside the link callback, before that happens.
- **Previews:** Workers with Durable Objects do not get per-version addresses. Use Cloudflare Previews with the staging database.
- **Cloudflare Access:** its Worker-level policies block WebSockets. Use a hostname-based one if staging needs protecting.
- **Word lists:** never edit `easy`, `normal`, `spicy` or `accepted` by hand. Change `blocked.txt` or `allow.txt`, run `data/scripts/build_words.py`, and read the difference.
- **Openers:** common openers such as "salet" and "soare" are missing from the open lists. `openers.txt` adds them, and a test fails if one is refused.

## Phase 1 checklist

- [ ] First deploy to a `workers.dev` address (the owner's Cloudflare account, steps in `docs/build-reference.md`)
- [ ] Offline: keep the app, the word list and the pack on the device
- [ ] Admin page to add a new day, typed twice, then `REBUILD_PACK`
- [ ] Calendar filters: unplayed, not solved
- [ ] Statistics from the games on this device
- [ ] Note after the game on the four days with two answers
- [ ] About page with a contact address, and a way to report a problem
- [ ] Settings: larger keyboard, high contrast
- [ ] Error alerts, and an alert at 70% of a daily limit

## Open questions for the owner

Site name (the working title is in `apps/web/src/site.ts` and `index.html`). Where most players are, which sets the database location. Whether rooms should come before accounts. Whether search engines may index the site after launch.
