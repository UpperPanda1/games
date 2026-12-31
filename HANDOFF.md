# Handoff

For whoever takes over next, a person or a new Claude session. This page says where things stand. [CLAUDE.md](CLAUDE.md) has the rules and the lessons, so read that one before changing code.

Last updated December 31, 2026, at the end of phase 1. Update it at the end of every phase.

## In one minute

- **What it is:** a website to play every past Wordle since June 19, 2021, alone or in live rooms. Unofficial, no account needed.
- **What works:** everything in phases 0 and 1. See the list below.
- **What does not exist yet:** accounts, sync, friends, boards. **Nothing is online yet.**
- **What comes next:** the owner does the first deploy with [DEPLOYMENT.md](DEPLOYMENT.md). Then phase 2, accounts and sync.

```
pnpm install
pnpm dev                    # http://localhost:5173, with real puzzles and rooms
pnpm check && pnpm test     # before every commit
```

The owner's page is at `/admin`. On your own computer the key is in `apps/api/.dev.vars`.

## What is built

| Part | What it does | Code |
| --- | --- | --- |
| Archive | Calendar of every day, filters, jump by number or date, arrow keys | `apps/web/src/archive` |
| Solo game | Board, keyboard, hard mode, copy result, saved after each guess | `apps/web/src/play` |
| Live rooms | 2 to 8 players, past puzzles or three word levels, reconnect, rematch | `apps/web/src/room`, `apps/api/src/room.ts`, `packages/core/src/room.ts` |
| Statistics | Streaks, guess spread, years, full months, latest games | `apps/web/src/stats`, `packages/core/src/stats.ts` |
| Offline | The app and all puzzles stay on the device. Updates wait for the player | `apps/web/sw`, `apps/web/precache.ts`, `apps/web/src/lib/updates.ts` |
| Owner's page | Add or correct a day, switch the puzzles off, read reports | `apps/web/src/admin`, `apps/api/src/admin.ts` |
| About | Unofficial statement, how it works, data, credits, report form | `apps/web/src/about` |
| Settings | Dark, light, high contrast, solid tiles, large keyboard, hard mode | `apps/web/src/settings` |

## How the pieces fit

1. The browser gets one text with every open answer from `GET /api/packs/past` and keeps it. All solo rules then run in the browser, so a game needs no network.
2. The server cuts that text by date, so a new day opens by the clock with no job to run.
3. Finished games live in local storage, one line per puzzle. The guesses are the truth: solved, lost and every statistic are worked out from them.
4. A room is different: its answers stay on the server until the reveal. The browser only draws the view it is sent.
5. All rules are pure functions in `packages/core`, tested without a browser or a network.

## Waiting for the owner

- [ ] First deploy, with a Cloudflare account ([DEPLOYMENT.md](DEPLOYMENT.md))
- [ ] Site name. "Word archive" is a working title, in `apps/web/src/site.ts`, `index.html` and `manifest.webmanifest`
- [ ] Where most players are, which sets the place of the database for good
- [ ] Whether search engines may list the site
- [ ] Whether accounts (phase 2) or more room features (phase 3) come first

## Known gaps

- **Puzzle #2020 (December 30, 2026) is not in `data/puzzles.csv`.** It opens at 12:00 UTC on December 31. Look it up in two places, then add it on `/admin` or in the file. Later days follow the same way.
- **Not tested:** Cloudflare itself, real phones, Safari, Firefox, and a full game with a screen reader. The browser tests use Chromium at 360 and 1280 pixels, with an automatic accessibility check on each screen.
- **Someone patient can fill the report box** (200 messages) from one address in about an hour. The owner can clear it with one button. Turnstile in phase 2 closes this.
- **No automatic alerts or backups.** `pnpm live:backup` and the dashboard do it by hand.
- **Clearing browser data erases games.** Accounts solve that.

## Checks

| Check | Result on December 31, 2026 |
| --- | --- |
| `pnpm check` | Clean |
| `pnpm test` | 277 tests pass |
| `pnpm e2e` | 20 pass in Chromium on GitHub. One runs on desktop only, so phone skips it |
| `wrangler deploy --dry-run` | Passed. Nothing has been deployed |

Two reviews by a fresh reader found 14 and 13 flaws in phases 0 and 1. All are fixed, each with a test where one was possible. See [docs/phase-0.md](docs/phase-0.md) and [docs/phase-1.md](docs/phase-1.md).

## Start phase 2 here

1. Read section 5 (accounts, sync and merging) and section 10 (security) of [docs/plan.md](docs/plan.md), and the "Merging two devices" rules in `CLAUDE.md`.
2. Write the merge rules in `packages/core` first, with tests in both orders. They need no server.
3. Then the tables, sign-in with Better Auth, and `PUT /api/results/:pack/:no`.
4. The owner needs to create a Google sign-in client, a Resend account and a Turnstile key. Ask early.
