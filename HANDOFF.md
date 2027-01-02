# Handoff

For whoever takes over next, a person or a new Claude session. This page says where things stand. [CLAUDE.md](CLAUDE.md) has the rules and the lessons, so read that one before changing code. To start a new Claude session, paste the prompt in [PROMPT.md](PROMPT.md).

Last updated January 2, 2027, after phase 8: the landing page, and 2048 checked. Update it at the end of every phase.

## In one minute

- **What it is:** a website to play every past Wordle since June 19, 2021, alone or in live rooms, with an account for those who want their games on every device. It stands at `/words`. At `/2048` is the game 2048 with the same accounts and friends, and a landing page at `/` leads to both. Unofficial, no account needed.
- **What works:** everything in phases 0, 1, 2, 5, 6, 7 and 8, and what the owner asked for since: the puzzle screen, password accounts, host controls, friends and the leaderboard. See the list below.
- **Rooms already work,** from the lobby to the rematch. Phase 3 adds to them.
- **What does not exist yet:** the launch (9), and a few options for word rooms. Past rooms are not wanted. **The site is online** at https://rgames.rsource.workers.dev.
- **What comes next:** the owner runs `pnpm live:backup`, `pnpm live:migrate` and `pnpm live:release`, and starts "Add puzzle days" once by hand on GitHub. Then the launch, or the rest for rooms.

```
pnpm install
pnpm dev                    # http://localhost:5173, with real puzzles and rooms
pnpm check && pnpm test     # before every commit
```

The owner's page is at `/admin`. On your own computer the key is in `apps/api/.dev.vars`. Accounts work there too.

## What is built

| Part | What it does | Code |
| --- | --- | --- |
| Landing page | Choose a game: two big icons made of tiles. Asks the server for nothing | `apps/web/src/home` |
| Addresses | The word game under `/words`, 2048 under `/2048`. Every address from before leads to its page | `apps/web/src/app/routes.tsx`, `games.ts` |
| First page of the word game | `/words` leads to the latest puzzle. A new one shows as soon as the site has it | `apps/web/src/play/latest.tsx` |
| Archive | Calendar of every day, filters, jump by number or date, arrow keys | `apps/web/src/archive` |
| Solo game | Board and keyboard sized to the window, a zoom for large desktop windows, previous, random and next puzzle, hard mode, copy result, words left after each guess, saved after each guess | `apps/web/src/play`, `apps/web/src/ui/zoom.tsx` |
| Live rooms | Join by code or link, 2 to 8 players, past puzzles or three word levels, 3 to 10 rounds, 1 to 5 minutes each, hard mode, points, reconnecting, late joiners, rematch. The host can remove a player and lock the room. No account needed | `apps/web/src/room`, `apps/api/src/room.ts`, `packages/core/src/room.ts` |
| Statistics | Streaks, guess spread, average over time, first words, repeated letters, years, full months, latest games | `apps/web/src/stats`, `packages/core/src/stats.ts`, `analysis.ts` |
| Offline | The app and all puzzles stay on the device. Updates wait for the player | `apps/web/sw`, `apps/web/precache.ts`, `apps/web/src/lib/updates.ts` |
| Owner's page | Add or correct a day, switch the puzzles off, read reports | `apps/web/src/admin`, `apps/api/src/admin.ts` |
| New days | Every hour, GitHub adds what either public list has | `.github/workflows/add-days.yml`, `data/scripts/add-days.ts`, `public-lists.ts` |
| Accounts | Username and password, change of password, name, download, deletion, sign-out on all devices | `apps/web/src/account`, `apps/api/src/accounts.ts`, `auth.ts` |
| Friends | Requests by username or link, live rooms, one leaderboard with six figures, results of friends on a puzzle | `apps/web/src/friends`, `apps/api/src/friends.ts`, `packages/core/src/friends.ts` |
| 2048 | Game by key, swipe or button, zoom, statistics, leaderboard, settings. The server plays every game again | `packages/core/src/2048`, `apps/web/src/2048`, `apps/api/src/sync-2048.ts`, `board-2048.ts` |
| Rooms for 2048 | Race to a tile, best score in time, same number of moves, or a long game. Joining and watching at any time, playing from the next round, up to 8 players and 16 people. Games without a clock stay 7 days and are listed under "Your open games" | `packages/core/src/2048/room.ts`, `apps/web/src/2048/room`, `apps/api/src/room-2048.ts` |
| Switch between the games | The name at the top left, and the menu on phones. The address alone decides the game | `apps/web/src/app/games.ts`, `switcher.tsx` |
| Sync | Games of an account on every device, also after playing offline | `packages/core/src/sync.ts`, `apps/api/src/sync.ts`, `apps/web/src/lib/sync.ts`, `games.ts` |
| About, Privacy | Unofficial statement, how it works, data, credits, report form | `apps/web/src/about`, `apps/web/src/privacy` |
| Settings | Dark, light, two color schemes, high contrast, outlined tiles, large keyboard, hard mode, and a way back to the screen before | `apps/web/src/settings` |

## How the pieces fit

1. The browser gets one text with every answer from `GET /api/packs/past` and keeps it. All solo rules then run in the browser, so a game needs no network.
2. A new day is in that text from the moment it is added, by the hourly job or on `/admin`. Rooms leave out days that have not ended everywhere.
3. Finished games live in local storage, one line per puzzle. The guesses are the truth: solved, lost and every statistic are worked out from them.
4. A room is different: its answers stay on the server until the reveal. The browser only draws the view it is sent.
5. With an account, the browser still plays from local storage. After a finished game, and when a page opens or closes, it sends what changed and gets what changed elsewhere. The server judges every game itself, and its copy is final.
6. All rules are pure functions in `packages/core`, tested without a browser or a network.

## Waiting for the owner

- [x] First deploy ([DEPLOYMENT.md](DEPLOYMENT.md))
- [ ] Release of phases 5 to 8, in this order: `pnpm live:backup`, `pnpm live:migrate` (adds four tables for 2048), `pnpm live:release`. It adds a Durable Object class, so there is no rolling back to the version before it
- [ ] Check that the repository has the variable `SITE_URL` and the secret `ADMIN_KEY`, then start "Add puzzle days" once by hand under Actions. "Looking after it" in [DEPLOYMENT.md](DEPLOYMENT.md) says how
- [ ] The check for robots, before many people come. Free, two keys
- [ ] Site name. "Word archive" is a working title, and since the landing page it names one of two games. The installed app still has it too. It stands in `apps/web/src/site.ts`, `index.html` and `manifest.webmanifest`
- [ ] Where most players are, which sets the place of the database for good
- [ ] Whether search engines may list the site

## Known gaps

- **The hourly job is a day behind.** Both public lists know a word only after its day. Today's puzzle is there today only if the owner adds it on `/admin`. If both lists stop, the run at 0:17 UTC fails and GitHub sends a mail.
- **Nobody has seen the hourly job run on GitHub yet.** It was run against a local site, and replayed over half a year of the two lists.
- **2048 cannot tell a person from a program.** A made-up score is impossible, a good solver is not.
- **A very long game of 2048 comes close to the processor limit.** 1,000 moves take about 2.5 ms on a server that has just started, 20,000 moves (the most there are) about 8 ms, measured on a computer and not on Cloudflare.
- **One game of 2048 on two devices without a connection:** whichever end reaches the server first stays.
- **Long games use up the free plan fastest.** Four people who play one for an hour without a break write about 2,900 rows of 100,000 a day.
- **Nobody is told when it is time to come back to a long game.** The list on the page Rooms shows it.
- **Not tested:** real phones, and a full game with a screen reader. The browser tests use Chromium at 360 and 1280 pixels, and the engines of Safari and Firefox on Linux, with an automatic accessibility check on each screen.
- **The first visit after the release,** for someone who has the site on the device: a link to `/words/…` or `/2048/…` shows "There is no such page" for some seconds, until the new version has loaded and opens it by itself.
- **As an installed app on an iPhone,** the last row of keys may touch the bar at the bottom edge. Not seen, only suspected from the code.
- **Friends are not told anything while the site is closed.** Requests and rooms show when someone opens it. The page asks again every 30 seconds.
- **Someone removed from a room can return with a cleared browser** and no account. The lock is the answer to that.
- **Someone patient can fill the report box** (200 messages) from one address in about an hour, as long as the Turnstile keys are not set. The owner can clear it with one button.
- **No automatic alerts or backups.** `pnpm live:backup` and the dashboard do it by hand.
- **Clearing browser data erases games** of players without an account.
- **A forgotten password cannot be reset.** There is no email address to prove who is asking. The page says so.
- **Someone with very many addresses can keep a name from signing in,** with 100 wrong tries an hour. Whoever is signed in already is not touched. More limits would only make this easier.
- **Turnstile was tested with a stand-in only.** Its real answers come once its keys are set.
- **Processor time is not measured on Cloudflare.** The slow part of a sign-in runs in the browser. The session check takes about 2 ms of processor time and 200 games about 2 ms here, but loading the sign-in library takes about 50 ms when a server starts. That should count as start-up, not as a request. Watch it on the live site.

## Checks

| Check | Result on January 2, 2027 |
| --- | --- |
| `pnpm check` | Clean |
| `pnpm test` | 930 tests pass |
| `pnpm e2e` | All pass on GitHub, in Chromium, and in the engines of Safari and Firefox. Some run on desktop only, so phone skips them |
| Speed of 2048 | Measured with every push on a processor four times slower, see [docs/phase-8.md](docs/phase-8.md). "Speed" under Actions does it alone |
| `wrangler deploy --dry-run` | Passed at the end of phase 2 |

A fresh reader reviewed each phase and found 14, 13 and 17 flaws, and 8 more when checking the fixes of phase 2. All are fixed, each with a test where one was possible. Phase 5 had twelve, see [docs/phase-5.md](docs/phase-5.md). Phase 6 had 20 in the plan and 14 in the code, see [docs/phase-6.md](docs/phase-6.md). Phase 7 had 20 in each, see [docs/phase-7.md](docs/phase-7.md). Phase 8 had nine, see [docs/phase-8.md](docs/phase-8.md). The new puzzle screen had nine more and the password accounts twelve, see [docs/phase-3.md](docs/phase-3.md). The others are in [docs/phase-0.md](docs/phase-0.md), [docs/phase-1.md](docs/phase-1.md) and [docs/phase-2.md](docs/phase-2.md).

## What is left for rooms

Not built, and put off on January 1, 2027 to keep the site simple, until real rooms show a need.

1. Read section 7 (rooms) of [docs/plan.md](docs/plan.md), and "Live room messages" in [docs/build-reference.md](docs/build-reference.md).
2. This is what the plan has and the code does not:

| Missing | Now |
| --- | --- |
| Signed-in players only, a range of years, skip puzzles that someone here has finished | A room has four options: words, rounds, time, hard mode |
| The last player's time drops to 30 seconds after 45 seconds of silence | Everyone waits until the time is up |
| Limits by person, and the check for robots | 10 new rooms a minute from one address |

3. The owner does not want past rooms, so nothing of a room is kept.
