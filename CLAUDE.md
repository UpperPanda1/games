# CLAUDE.md

Read this first in every session. It holds the facts, decisions and rules that are easy to get wrong. The detail lives in `docs/`.

## What this is

A public website where anyone can play every past Wordle puzzle, keep a record, compare with friends, and play live rooms on past puzzles or dictionary words. Dark mode by default, no account needed to play.

It is independent and unofficial. The New York Times owns the Wordle trademark.

## Current state

- **Phase:** 0, prepare. The repository holds only the plan. There is no application code yet.
- **Next:** see "Phase 0 checklist" below.

Update this section in the same change that finishes a phase or moves the next step.

## Where to look

| You need                                                       | Read                      |
| -------------------------------------------------------------- | ------------------------- |
| Why something was decided, features, room rules, costs, phases | `docs/plan.md`            |
| Screens, flows, colors, type, spacing, accessibility           | `docs/design.md`          |
| Tables, queries, API routes, room messages, deploy steps       | `docs/build-reference.md` |

Read only the section you need. If code and docs disagree, find out which is right, then fix both in one change.

## Rules that must not be broken

1. **Never commit past answers** or a file they can be read from while this repository is public. The first load lives in `private/`, which must be in `.gitignore`.
2. **Never collect data from nytimes.com by script,** and never add code that calls its private endpoints. New days are typed in by a person on the admin page.
3. **Never put "Wordle" or a near spelling in the site name, domain, package names or logo.** Use it only to describe the archive. Never copy the Times' code, artwork, colors, wording or accepted-word list.
4. **Never send a room's answer, puzzle number or date to a browser before the reveal.** This includes logs, errors and analytics.
5. **Never trust a score, a status or a time from the browser.** The server works them out from the guesses and its own clock.
6. **Never commit secrets.** Use `wrangler secret put` for deployed values and `.dev.vars` locally. Both `.dev.vars` and `.env*` stay out of git.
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

| Topic         | Decision                                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Hosting       | Cloudflare only: Workers, static assets, D1, Durable Objects                                             |
| Front end     | React single-page app with Vite. No server rendering                                                     |
| API           | Hono on one Worker. Only `/api/*` reaches the Worker, so page loads stay free                            |
| Rooms         | One Durable Object per room, sleeping WebSockets, alarms for every deadline                              |
| Database      | D1 through Drizzle. Plain SQL is fine where it is clearer                                                |
| Sign-in       | Better Auth: guest, Google, six-digit email code. No passwords                                           |
| Solo guesses  | Checked in the browser for speed and offline play, then checked again by the server on save              |
| Puzzle source | The database, after the first load. Handed out by `GET /api/packs/:pack`, which checks the on/off switch |
| Order of work | Archive, accounts, rooms, friends, analytics, launch                                                     |
| Left out      | Chat, ads, badges, coins, native apps, an answer list page                                               |

## Layout to build

```
apps/web         React app
apps/api         Worker: routes, sign-in, sync, admin, scheduled jobs
  src/room.ts    Durable Object shell: storage, sockets, alarm. No rules here
packages/core    Pure rules: mark, score, merge, room, sources
packages/db      Drizzle tables, migrations, queries
data             Word lists, blocked.txt, allow.txt, ATTRIBUTION.md, scripts
private          First-load puzzle file. Ignored by git
e2e              Playwright tests and the room load test
docs             Plan, design, build reference
```

**Dependency direction:** `web` and `api` may import `core`. `api` may import `db`. `core` imports nothing from the project and no platform code: no React, no Workers types, no `fetch`, no `Date.now()`, no `Math.random()`. Pass time and randomness in.

## Commands

None of these exist yet. Create them in phase 0 with exactly these names, then delete this sentence.

| Command                               | Does                                                        |
| ------------------------------------- | ----------------------------------------------------------- |
| `pnpm dev`                            | Web app and Worker with local D1 and Durable Objects        |
| `pnpm check`                          | Biome, then `tsc` across the workspace                      |
| `pnpm test`                           | Unit and Worker tests. `pnpm test <path>` runs one file     |
| `pnpm e2e`                            | Playwright on phone and desktop sizes                       |
| `pnpm db:generate`, `pnpm db:migrate` | Create a migration, apply it locally                        |
| `pnpm data:check`                     | Checks word lists, and the private puzzle file when present |

Run `pnpm check && pnpm test` before every commit. Run `pnpm e2e` when a screen or flow changed.

## Domain facts

**Puzzles**

- A puzzle is identified by `(pack, no)`, never by its word. Words repeat: the first repeat is #1689.
- For the `past` pack, day = June 19, 2021 + `no` days. So #0 is 2021-06-19 and #1689 is 2026-02-02. Use calendar dates, not local timestamps.
- On #241, #284, #324 and #325 some players saw an older word. It goes in `alt_answer` and is not accepted as a win.
- A new day opens at 12:00 UTC on the following day, when that date has ended everywhere.

**Marking a guess:** two passes. First mark letters in the right place, then give out the remaining letters from left to right. One pass gets repeated letters wrong. The code and test cases are in `docs/build-reference.md`.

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
- A round ends when every player who is not marked away has finished, or at the deadline. It must need at least one present player, or an empty room races through its rounds.
- While playing, others see only a guess count. Their colors show once the viewer has finished, letters at the reveal.
- A guess is identified by round and index, so sending it twice returns the first reply.
- The word pool never drops below 200, and holds each word once.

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

- `src/room.ts` loads state, calls the pure room function, saves, then sends. Save before replying.
- Use alarms, never `setTimeout` or `setInterval`, because a running timer stops the room from sleeping and costs money. Alarms can fire twice, so check the state first.
- Memory can vanish at any time. Rebuild from storage when the object wakes.

**Text on screen:** plain and short, with no exclamation marks. "Not in the word list", "Solved in 4", "Room is full".

## Testing

- `core`: unit tests for every rule and edge case. Write the test first when fixing a bug.
- `api`: run against real local D1 and Durable Objects, not mocks. For each route test the owner, a friend, a stranger and nobody signed in.
- Rooms: simulate dropping, returning, sending twice, sending late and everyone leaving. One test must assert that no message before the reveal contains the answer, number or date.
- Screens: Playwright at 360 px and 1280 px, plus an automated accessibility check.
- Never put a real past answer in a test or fixture. Use made-up puzzles in a `test` pack.

**A change is done when** checks and tests pass, new behavior has a test, it works by keyboard and at 360 px, both themes were looked at, and docs match. Report what was run and what was not.

## Limits to design for

- Free plan each day: 100,000 Worker requests, 100,000 D1 rows written, 5 million rows read, 13,000 GB-seconds of rooms, 100 sign-in emails.
- 10 ms of processor time per request on the free plan. Keep heavy work in the browser or in batches.
- About 10 row writes per finished game. Save an unfinished game when the page is hidden, not after every guess.
- D1 databases stop at 500 MB on the free plan and 10 GB on paid.

## Git

- Work on a branch named `feat/…`, `fix/…`, `docs/…` or `chore/…`. Do not push code straight to `main`.
- Commit messages follow Conventional Commits, for example `feat(core): mark repeated letters`. One purpose per commit.
- A pull request says what changed for a player, how it was tested, and what is left. Add screenshots for screen changes.
- Do not mix refactoring with a feature, and do not touch unrelated files.

## How to run a session

1. Read this file, check `git status` and the recent commits, and find the current phase in `docs/plan.md`, section 12.
2. Say in a few lines what you will change and how you will check it. Take the smallest step that leaves the project working.
3. Read the code around a change before editing, and follow the patterns already there.
4. Check outside facts (prices, limits, library APIs) in current documentation. Do not rely on memory for them.
5. Before finishing, run the checks, update "Current state", and list anything not verified.

## Things that will trip you up

- **License:** the repository is GPL-3.0. A new dependency or data file needs a compatible license. Word-frequency data is CC BY-SA 4.0, so credit it in `data/ATTRIBUTION.md`.
- **Test versions:** on December 31, 2026 the Cloudflare Vitest pool needed Vitest 4.1, while the newest Vitest was 5. Check peer versions before upgrading.
- **Node:** use 22.22 or newer, the lowest version React Router 8 accepts.
- **Guest accounts:** Better Auth deletes the guest when it is linked to a real account. Move room history inside the link callback, before that happens.
- **Previews:** Workers with Durable Objects do not get per-version addresses. Use Cloudflare Previews with the staging database.
- **Cloudflare Access:** its Worker-level policies block WebSockets. Use a hostname-based one if staging needs protecting.
- **Word filter:** the first dictionary filter wrongly dropped "breed" and "greed", and let through a first name and a slur. The lists need a human read.
- **Openers:** common openers such as "salet" and "soare" are missing from the ENABLE list. Test the accepted list against popular openers.

## Phase 0 checklist

- [ ] Site name chosen by the owner
- [ ] `.gitignore` with `private/`, `.dev.vars`, `.env*`, `node_modules/`, `dist/`, `.wrangler/`
- [ ] pnpm workspace, strict TypeScript, Biome, Vitest, and the commands above
- [ ] Checks running on every pull request
- [ ] `core` tile marking with the documented test cases
- [ ] Puzzle file compared in full across two lists, kept in `private/`
- [ ] Room word lists filtered, read by a person, and credited
- [ ] A room that two browsers can join and that survives a refresh
- [ ] Sign-in, a 200-game import and room creation measured against 10 ms

## Open questions for the owner

Site name. Where most players are, which sets the database location. Whether rooms should come before accounts. Whether search engines may index the site after launch.
