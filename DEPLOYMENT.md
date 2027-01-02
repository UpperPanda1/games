# Deploying to Cloudflare

This puts the site online for the first time, and says what to do afterwards. The first time takes about half an hour, and nothing here costs money unless it says so.

All commands run from the top folder of the project, on a computer where `pnpm install && pnpm check && pnpm test` works.

## Workers or Pages?

**Workers.** The site is one Cloudflare Worker that also serves the pages. A Cloudflare Pages project [cannot create a Durable Object](https://developers.cloudflare.com/pages/functions/bindings/#durable-objects), and every live room is one. On Pages you would need the same Worker next to it, and two deploys that have to match.

You lose nothing by it. Page files are free and unlimited on Workers too, and a push to GitHub can deploy the site by itself, as on Pages (see "Deploy on every push").

| Part | What it does | Where it is set up |
| --- | --- | --- |
| Worker `games` | The API under `/api`, and pages that are not files | `apps/api/wrangler.jsonc` |
| Static files | The app, fonts and icons, from `apps/web/dist/client` | made by `pnpm build` |
| D1 database `games` | Puzzles, the on/off switch, reports, accounts with their games and friends | `apps/api/migrations` |
| Durable Object `Room` | One for each live room of words | `apps/api/src/room.ts` |
| Durable Object `Room2048` | One for each live room of 2048 | `apps/api/src/room-2048.ts` |
| Rate limits | New rooms, reports, sign-in, sync, tries at the owner's key | `apps/api/wrangler.jsonc` |
| Secret `ADMIN_KEY` | Opens the owner's page at `/admin` | Cloudflare only, never in git |
| Accounts | Sign-in and saved games. Off until `AUTH_SECRET` is set | "Accounts" below |

## First deploy

**1. Account.** Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) and turn on two-step sign-in. Then connect this computer:

```
pnpm --filter @games/api exec wrangler login
```

**2. Database.** The place is a hint for where most players are, and it cannot be changed later: `apac` Asia, `weur` or `eeur` Europe, `enam` or `wnam` North America, `oc` Oceania.

```
pnpm --filter @games/api exec wrangler d1 create games --location apac
```

If it offers to change the config file, say no. Copy the `database_id` it prints into the `d1_databases` line of `apps/api/wrangler.jsonc`:

```jsonc
"d1_databases": [
  { "binding": "DB", "database_name": "games", "database_id": "paste-it-here", "migrations_dir": "migrations" }
]
```

The id is not a secret, so commit it.

**3. Tables and puzzles.**

```
pnpm live:migrate
pnpm live:seed
```

**4. Deploy.** This runs every check first. It asks for a `workers.dev` name if the account has none yet, and prints the address at the end.

```
pnpm live:release
```

**5. The owner's key.** Make a long random one, keep it in your password manager, and paste it when the second command asks. Under 20 characters it counts as not set.

```
openssl rand -base64 30
pnpm --filter @games/api exec wrangler secret put ADMIN_KEY
```

**6. Look at it.** Everything in this list has passed on a local copy, but never yet on Cloudflare itself.

- [ ] The calendar opens, and a game can be played to the end
- [ ] `/` shows both games, and each icon leads to its game
- [ ] `/words/play/past/1062` opens directly, and the old `/play/past/1062` leads there
- [ ] A room works between a phone on mobile data and a computer
- [ ] In airplane mode, after one visit, the site still opens
- [ ] `/admin` opens with the key. Switch the puzzles off, check in a private window, and switch them on again
- [ ] `/assets/none.js` says "Not found", not the page

## Accounts

People sign in with a username and a password. This needs one secret and no outside service. Until it is set, the sign-in page says that accounts are not open yet, and everything else works.

**1. Open accounts.** This makes a random secret and stores it, without showing it:

```
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))" | pnpm --filter @games/api exec wrangler secret put AUTH_SECRET
```

Setting it again later signs everyone out, and does no other harm. The passwords do not depend on it.

**2. The check for robots.** Not needed, but a good idea before many people come: without it, a script can make up to 40 accounts a day from one connection, and 1,000 a day in all. In Cloudflare, open Turnstile and add a widget for your address, type "Managed". It is free. Store its two keys, each with this command, as `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET`:

```
pnpm --filter @games/api exec wrangler secret put NAME
```

**A forgotten password cannot be reset,** not by you either, because the site knows no email address. The page says so before an account is made.

**3. Check it.**

- [ ] An account can be made, and opens on a second device
- [ ] A game finished on a phone shows on a computer after a reload
- [ ] Deleting the account works
- [ ] In Workers & Pages, `games`, Metrics, the processor time of requests stays below 10 ms. Error 1102 means that it does not. The $5 plan lifts the limit

## Later releases

1. If there is a new file in `apps/api/migrations`, run `pnpm live:backup`, then `pnpm live:migrate`. Migrations only add things, so the running version keeps working.
2. Run `pnpm live:release`.

Players with the site open see "A new version is ready" and choose when to reload. A running game is never interrupted. Live rooms reconnect by themselves within a few seconds.

**To go back,** use the version list under Workers & Pages, `games`, Deployments, or:

```
pnpm --filter @games/web exec wrangler rollback
```

That changes the code only, not the data. It does not work past a release that added or renamed a Durable Object class. The one with rooms for 2048 is such a release.

## Deploy on every push

Optional. Do the first deploy by hand, then open Workers & Pages, `games`, Settings, Builds, and connect the GitHub repository:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | empty |
| Build command | `pnpm check && pnpm test && pnpm build` |
| Deploy command | `pnpm --filter @games/web exec wrangler deploy` |
| Builds for other branches | off |

The Node and pnpm versions come from `.node-version` and `package.json`. Cloudflare does not wait for GitHub's browser tests, and it does not run migrations: run `pnpm live:migrate` before you push code that needs one.

Once this is on, every push to `main` is a release. Change rule 9 in `CLAUDE.md` in the same step, and do further work on branches.

## Your own domain

1. Add the domain to the Cloudflare account. It has to use Cloudflare's name servers. Buying one there costs about the wholesale price.
2. Add this to `apps/api/wrangler.jsonc`, then release:

```jsonc
"routes": [{ "pattern": "example.com", "custom_domain": true }]
```

3. In the domain's settings, under SSL/TLS, Edge Certificates, turn on "Always Use HTTPS". This is required: without it, someone who opens the site with `http://` gets a page with no puzzles.
4. If the check for robots is on, add the new address to the Turnstile widget. Accounts move along, and people sign in once more.

Keep "Wordle" and near spellings out of the name. Games without an account are saved per address, so move to the final domain before inviting many people: records on the `workers.dev` address do not come along.

**Search engines** are kept out by `X-Robots-Tag: noindex` in `apps/web/public/_headers`. Delete that line to let them in, and check `apps/web/public/robots.txt`.

## Looking after it

| When | What |
| --- | --- |
| Every few days | Open `/admin` and read the reports. Days that are due stand there too, if the hourly job has missed any |
| When you like | Add today's word on `/admin`. Everyone gets it at once. Otherwise the job brings it a day later |
| Now and then | Copy added days into `data/puzzles.csv`, so that a new database starts complete. A **corrected** word has to go there too, or the next `pnpm live:seed` puts the old one back |
| Weekly | `pnpm live:backup` writes `.wrangler/backup.sql`. Keep a copy somewhere safe, because it holds the players' usernames and the hashes of their passwords, and **delete copies after 30 days**: the privacy page promises that. Cloudflare can also rewind the database, 7 days on the free plan and 30 on the paid one. After that, players' browsers notice it on their next visit and send again the games that the database lost. Accounts that were deleted since then come back, so delete them again |
| After 60 quiet days | GitHub switches the hourly job off when nothing happens in the repository. Under Actions, "Add puzzle days", switch it on again |
| After a problem | Workers & Pages, `games`, Logs shows every error |

**New days come by themselves.** Every hour, GitHub runs "Add puzzle days" (`.github/workflows/add-days.yml`). It asks the site which day comes next, and adds it if either of two public lists has it. If the lists differ on a word, it adds nothing and says so. At 0:17 UTC the run fails, and GitHub sends a mail, if a day that has ended is still missing. It needs two settings on GitHub, under Settings, Secrets and variables, Actions:

| Kind | Name | Value |
| --- | --- | --- |
| Variable | `SITE_URL` | The address of the site, without a slash at the end |
| Secret | `ADMIN_KEY` | The same key as on the site |

To try it: Actions, "Add puzzle days", "Run workflow". It says what it added, or what is missing.

**If someone asks for the puzzles to be removed:** open `/admin` and switch them off. New visitors stop getting them at once. An open page asks again within 15 minutes, and a device that comes back erases its copy. A device that stays offline keeps its copy until it is online again. Rooms with dictionary words go on working. Then answer the message.

**Limits.** The free plan allows each day 100,000 API requests, 5 million rows read, 100,000 rows written and 13,000 GB-seconds of rooms. After that, requests fail until 00:00 UTC, but nothing is billed, and solo games go on for anyone who has visited before. Usage is on the Workers & Pages overview. Look under Notifications for an alert on Workers usage, and set it to 70% if your plan offers one: Cloudflare's own list only promises usage alerts on paid plans. The $5 plan raises every limit far beyond what a few thousand players need.

## If something goes wrong

| You see | Likely reason |
| --- | --- |
| "The puzzles did not load. The server did not answer" | Step 3 was skipped, or `database_id` belongs to another database |
| "These puzzles are not available" | They are switched off in `/admin`, or `pnpm live:seed` has not run |
| `/admin` says "Not found" | `ADMIN_KEY` is missing or shorter than 20 characters |
| "Too many tries. Wait a minute" | More than 30 requests to the owner's page in a minute |
| "Accounts are not open yet" | `AUTH_SECRET` is missing or shorter than 32 characters |
| "No more accounts can be made today" | 1,000 were made since 00:00 UTC, most likely by a script. Set up the check for robots |
| Deploy fails on `database_id` | Step 2 was not finished |
| Someone sees an old version | They have not pressed "Reload" yet. Closing every tab of the site does the same |

Prices and limits were read on December 31, 2026: [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Builds](https://developers.cloudflare.com/workers/ci-cd/builds/).
