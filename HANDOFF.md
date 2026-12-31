# Handoff

For whoever takes over next, a person or a new Claude session. This page says where things stand. [CLAUDE.md](CLAUDE.md) has the rules and the lessons, so read that one before changing code.

Last updated December 31, 2026, at the end of phase 2. Update it at the end of every phase.

## In one minute

- **What it is:** a website to play every past Wordle since June 19, 2021, alone or in live rooms, with an account for those who want their games on every device. Unofficial, no account needed.
- **What works:** everything in phases 0, 1 and 2. See the list below.
- **What does not exist yet:** friends, boards, room history. **Nothing is online yet.**
- **What comes next:** the owner does the first deploy with [DEPLOYMENT.md](DEPLOYMENT.md). Then phase 3, more for rooms.

```
pnpm install
pnpm dev                    # http://localhost:5173, with real puzzles and rooms
pnpm check && pnpm test     # before every commit
```

The owner's page is at `/admin`. On your own computer the key is in `apps/api/.dev.vars`. Signing in works there too: the code is printed in the terminal in place of an email.

## What is built

| Part | What it does | Code |
| --- | --- | --- |
| Archive | Calendar of every day, filters, jump by number or date, arrow keys | `apps/web/src/archive` |
| Solo game | Board, keyboard, hard mode, copy result, saved after each guess | `apps/web/src/play` |
| Live rooms | 2 to 8 players, past puzzles or three word levels, reconnect, rematch | `apps/web/src/room`, `apps/api/src/room.ts`, `packages/core/src/room.ts` |
| Statistics | Streaks, guess spread, years, full months, latest games | `apps/web/src/stats`, `packages/core/src/stats.ts` |
| Offline | The app and all puzzles stay on the device. Updates wait for the player | `apps/web/sw`, `apps/web/precache.ts`, `apps/web/src/lib/updates.ts` |
| Owner's page | Add or correct a day, switch the puzzles off, read reports | `apps/web/src/admin`, `apps/api/src/admin.ts` |
| Accounts | Emailed code or Google, name, download, deletion, sign-out on all devices | `apps/web/src/account`, `apps/api/src/accounts.ts`, `auth.ts` |
| Sync | Games of an account on every device, also after playing offline | `packages/core/src/sync.ts`, `apps/api/src/sync.ts`, `apps/web/src/lib/sync.ts`, `games.ts` |
| About, Privacy | Unofficial statement, how it works, data, credits, report form | `apps/web/src/about`, `apps/web/src/privacy` |
| Settings | Dark, light, high contrast, solid tiles, large keyboard, hard mode | `apps/web/src/settings` |

## How the pieces fit

1. The browser gets one text with every open answer from `GET /api/packs/past` and keeps it. All solo rules then run in the browser, so a game needs no network.
2. The server cuts that text by date, so a new day opens by the clock with no job to run.
3. Finished games live in local storage, one line per puzzle. The guesses are the truth: solved, lost and every statistic are worked out from them.
4. A room is different: its answers stay on the server until the reveal. The browser only draws the view it is sent.
5. With an account, the browser still plays from local storage. After a finished game, and when a page opens or closes, it sends what changed and gets what changed elsewhere. The server judges every game itself, and its copy is final.
6. All rules are pure functions in `packages/core`, tested without a browser or a network.

## Waiting for the owner

- [ ] First deploy, with a Cloudflare account ([DEPLOYMENT.md](DEPLOYMENT.md))
- [ ] Site name. "Word archive" is a working title, in `apps/web/src/site.ts`, `index.html` and `manifest.webmanifest`
- [ ] Where most players are, which sets the place of the database for good
- [ ] Whether search engines may list the site
- [ ] Keys for accounts: Google, and for codes by email a domain, Turnstile and Resend ("Accounts" in [DEPLOYMENT.md](DEPLOYMENT.md))

## Known gaps

- **Puzzle #2020 (December 30, 2026) is not in `data/puzzles.csv`.** It opens at 12:00 UTC on December 31. Look it up in two places, then add it on `/admin` or in the file. Later days follow the same way.
- **Not tested:** Cloudflare itself, real phones, Safari, Firefox, and a full game with a screen reader. The browser tests use Chromium at 360 and 1280 pixels, with an automatic accessibility check on each screen.
- **Someone patient can fill the report box** (200 messages) from one address in about an hour, as long as the Turnstile keys are not set. The owner can clear it with one button.
- **No automatic alerts or backups.** `pnpm live:backup` and the dashboard do it by hand.
- **Clearing browser data erases games** of players without an account.
- **Google, Resend and Turnstile were tested with stand-ins only.** Their real answers come with the first deploy.
- **Sign-in is the heaviest request.** The session check takes about 2 ms of processor time and 200 games about 2 ms here, but loading the sign-in library takes about 50 ms when a server starts. That should count as start-up, not as a request. Watch it after the deploy.

## Checks

| Check | Result on December 31, 2026 |
| --- | --- |
| `pnpm check` | Clean |
| `pnpm test` | 413 tests pass |
| `pnpm e2e` | 28 pass in Chromium on GitHub. One runs on desktop only, so phone skips it |
| `wrangler deploy --dry-run` | Passed. Nothing has been deployed |

A fresh reader reviewed each phase and found 14, 13 and 17 flaws. All are fixed, each with a test where one was possible. See [docs/phase-0.md](docs/phase-0.md), [docs/phase-1.md](docs/phase-1.md) and [docs/phase-2.md](docs/phase-2.md).

## Start phase 3 here

1. Read section 7 (rooms) of [docs/plan.md](docs/plan.md), and "Live room messages" in [docs/build-reference.md](docs/build-reference.md).
2. The live part exists: lobby, rounds, scoring, reconnecting, rematch. What is missing: results that are kept, a list of past rooms, removing or locking by the host, and limits against floods of rooms.
3. A signed-in player should keep a seat by account, not only by the token of the browser. Rooms are joined over `GET /api/rooms/:code/socket`, where the session cookie arrives too.
4. A puzzle seen in a room must not count as a normal solo game afterwards (`after_room` in the plan). `results` needs a column for that.
