# Build plan

Version of December 31, 2026. Companion files: [design.md](design.md) for screens and visual rules, [build-reference.md](build-reference.md) for tables, queries, API and room messages. The working rules for contributors and coding sessions are in [CLAUDE.md](../CLAUDE.md).

The product is one dark, keyboard-first web app where anyone can play every past Wordle puzzle, keep a record, compare with friends and play live rooms. It runs on Cloudflare: a React front end, one API Worker, a D1 database, and one Durable Object per live room. The estimate is $0 a month up to about 1,000 daily players, then from $5 a month.

| Decision      | Choice                                                    | Main reason                                                                                |
| ------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Launch shape  | Public, with every past puzzle, no account needed to play | The archive is the product. Each puzzle set is a pack that the server can switch on or off |
| Name and look | Original name, blue and orange tiles                      | The site has its own identity, and the colors are easier for color-blind players           |
| Home screen   | The calendar archive itself                               | Any day since June 19, 2021 is at most three taps away                                     |
| Front end     | React, TypeScript, Vite, installable and offline-capable  | Play needs instant feedback, not server-rendered pages                                     |
| API and rooms | Cloudflare Workers with Hono, Durable Objects for rooms   | Every player in a room reaches the same object, which owns the clock and the answers       |
| Database      | Cloudflare D1 (SQLite)                                    | Plain SQL, free to start, same platform                                                    |
| Sign-in       | Play as a guest, then Google or an emailed code           | No passwords to store or leak                                                              |
| Build order   | Archive, accounts, rooms, friends, analytics, launch      | Each step is usable by itself                                                              |

Assumptions: one developer or a small team, a running cost near zero, players mostly in Asia-Pacific, and English words only.

## 1. Identity and content rules

This is an independent, unofficial project with no link to The New York Times, which owns the Wordle trademark. These rules apply to every change:

- **Name:** the site's name must not contain "Wordle" or a near spelling. Run a trademark search before buying a domain. Use the word only to describe which puzzles the archive holds.
- **Look:** use this project's own colors, type, layout, sharing text and help text. Do not copy the Times' code, artwork, wording or accepted-word list.
- **Data collection:** do not collect answers from the Times by script. Its terms bar [automated collection and archiving](https://thenewyorktimeshelpcenter.helpjuice.com/115002797688-Policies/115014893428-Terms-of-Service/version/2?kb_language=en_US) without written consent.
- **Say so on the site:** the footer and the About page state that the site is unofficial, and give a contact address that someone reads.
- **Packs:** every puzzle belongs to a pack, and past puzzles are one pack. The server decides whether to hand a pack out, so content can be withdrawn within minutes without a deploy. A device that already downloaded a pack keeps it until it next connects.
- **Repository:** never commit the answer list or any other secret of play here while the repository is public. It is loaded straight into the database.

## 2. Puzzle data

The full history is available and small: 2,021 puzzles, numbered 0 to 2020, for June 19, 2021 to December 30, 2026. The numbering starts in June 2021, though the game only became public that October.

A first check compared 14 puzzle numbers across three public lists ([YourDictionary](https://wordfinder.yourdictionary.com/wordle/answers/), [Beebom](https://beebom.com/puzzle/past-wordle-answers/) and [Past Wordle Words](https://pastwordlewords.com/)). They agreed on the official answer every time. Nobody has compared all 2,021 yet, so that is the first task of the build.

| Irregularity                    | What happened                                                                                                                                                                                                                                                                | How the site handles it                                                             |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Days with two answers           | On #241, #284, #324 and #325 some players saw an older word                                                                                                                                                                                                                  | Store the replacement as the answer and the old word as a note shown after the game |
| Repeated answers                | None before #1689. The Times [began reusing words](https://www.tomsguide.com/gaming/wordle-just-confirmed-major-change-for-next-week-and-its-controversial) on February 2, 2026, and [one list](https://wordlegameunlimited.com/past-wordle-words/) counts 35 by December 29 | Key every puzzle by pack and number, never by word                                  |
| Words outside the original list | The same list counts 91 editor-added answers since March 2023                                                                                                                                                                                                                | Merge every past answer into the accepted-guess list, and test it                   |
| Skipped days                    | None found in the three lists                                                                                                                                                                                                                                                | A check fails the build if a date or number is missing                              |

**Where it lives.** The first load comes from a checked file, `private/puzzles.csv`, which must stay out of git. After that the database is the only source of truth, and a nightly job writes a CSV copy to private storage as a backup. The browser downloads the pack through the API, which checks the on/off switch first. All 2,021 answers come to about 10 KB before compression, and the app then keeps them for offline play. If the server says the pack is off, the app deletes its copy.

**Adding a new day.** Someone who has played types the word twice on an admin page and notes where it came from. The database gives it a release time: 12:00 UTC on the next day, when that date has ended everywhere. This avoids spoiling a puzzle that people are still playing. No deploy is needed. A missed day shows as "not added yet", and a reminder goes to the admin after 48 hours.

## 3. Dictionary words for rooms

Use a separate, friendlier word list for rooms, and a much larger list for what counts as a valid guess. The sizes below come from a first version built from open data, before hand review.

| List             | Source and filter                                                    | Size            | License                      |
| ---------------- | -------------------------------------------------------------------- | --------------- | ---------------------------- |
| Easy             | Common US words, no plain plurals or -ed forms, frequency 4.0 and up | 734             | See below                    |
| Normal (default) | Easy plus frequency 3.2 to 4.0                                       | 1,516           | See below                    |
| Spicy (optional) | Normal plus frequency 2.6 to 3.2                                     | 2,223           | See below                    |
| Accepted guesses | SCOWL to size 70, ENABLE, every room word and every past answer      | More than 8,600 | Permissive and public domain |

Typical words are "cabin", "bread" and "fruit" in Easy, "elbow", "stern" and "liner" in Normal, and "tiara", "jetty" and "irate" in Spicy.

- **Sources:** SCOWL supplies the words and may be used freely if its notice is kept. wordfreq supplies the frequency score. Its code is Apache 2.0 and its data is CC BY-SA 4.0, so credit it in `data/ATTRIBUTION.md` and publish the filtered list under the same license. ENABLE is public domain.
- **Hand review is required.** The filter let through a first name, slang, and at least one word that many people consider a slur. Reading 1,516 words at four seconds each takes under two hours. Keep removals in `data/blocked.txt`.
- **Two known filter errors:** it drops "breed" and "greed" as if they were -ed forms. Keep a short `data/allow.txt` for these.

**Test the accepted list against real openers.** ENABLE alone has 8,636 five-letter words, yet it lacks popular openers such as "salet", "soare" and "roate". Check the 50 most common openers and add any that are missing, because a refused opener feels like a bug.

## 4. Features

| Area         | First release                                                                                               | Later                                               |
| ------------ | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Archive      | Calendar by year and month, jump to a number or date, random unplayed, next unplayed, filters, offline play | Collections such as "hardest 50", notes on a puzzle |
| Play         | Hard mode, color settings, optional timer, share text, resume                                               | Other word lengths, custom puzzles by link          |
| Accounts     | Guest play, Google or email code, merge, export, delete                                                     | Passkeys                                            |
| Track record | Win rate, guess spread, streaks, months completed, full history                                             | Yearly summary                                      |
| Analytics    | Trends, opening words, repeated-letter results, information gained per guess                                | Compare against a solver                            |
| Friends      | Invite link, side-by-side comparison, friends boards                                                        | Groups                                              |
| Leaderboards | Friends: weekly, average, rooms                                                                             | Opt-in public board                                 |
| Rooms        | 2 to 8 players, past puzzles or dictionary, 3, 5, 7 or 10 rounds, rematch                                   | Own-pace mode, teams, spectators                    |

**Left out on purpose:** free-text chat (it needs moderation), ads, badges and coins, native mobile apps, and an answer list page. The installable web app covers phones.

## 5. Accounts, sync and merging

People play first and sign up only when they want to keep or compare something.

1. **Guest archive play** stays in the browser's own storage. It works offline and writes nothing to the server.
2. **Joining a room** creates a guest identity on the server, because a room needs to know who is who.
3. **Signing in** uses Google or a six-digit emailed code. The browser then asks "Add 37 games from this device?" before uploading. Any guest room history moves to the account.
4. **A second device** downloads the account's results when it opens, then sends only changes.
5. **Signing out** hides that account's games on the device. Local data is stored per account, with one separate guest area, so two people sharing a browser never mix records.

Merging follows fixed rules. Finished games end up the same whichever device syncs first:

| Case                                      | Rule                                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------- |
| Only one side has the puzzle              | Keep it                                                                   |
| One side finished, the other in progress  | Keep the finished game                                                    |
| Both finished                             | Keep the one finished earlier, and tell the player the other was dropped  |
| Both in progress, one continues the other | Keep the longer one                                                       |
| Both in progress, different guesses       | Keep the copy that reached the server first, and tell the player          |
| Uploaded at sign-up                       | Counts in personal stats, marked as imported, earns no leaderboard points |
| Replaying a finished puzzle               | Never changes the first result                                            |

Stats totals are rebuilt from the results after a merge, never added together. That prevents double counting.

## 6. Track record, leaderboards and comparison

**Score.** A win in g guesses earns 7 − g points, from 6 down to 1. A loss earns 0. For averages, a loss counts as 7.

**Two streaks, clearly named.** The day streak counts days in a row with at least one finished puzzle, in the player's own time zone. The win streak counts finished puzzles won in a row, in the order played.

**Leaderboards.**

- **This week** (the default) ranks friends by points from their first 10 finished puzzles each day. The cap keeps it from rewarding hours online. The day and week are those in which the server receives the result, in UTC, so changing a device's clock gains nothing. Weeks start Monday 00:00 UTC.
- **Average** needs 30 finished puzzles. It uses an adjusted average, (sum + 20 × 4.2) ÷ (games + 20), so a lucky short run does not lead. The 4.2 is a starting guess, to be replaced by the site's real average.
- **Rooms** ranks friends by room wins and shows how many rooms each has played. A room counts only if at least two people finished it.
- **Ties** share a place.

Past answers are public, so no archive leaderboard can be cheat-proof. Friends boards rely on trust. If you add a public board, make it opt-in and say so on the page.

**Comparing with a friend** uses only puzzles that both have finished: wins, losses and draws, average difference, overlaid guess spreads, and a list of the biggest gaps. If you have not finished a puzzle, a friend's result shows as colors without letters.

**Analytics worth having:** guess spread, 30-game moving average, results by year, best and worst opening words (after five uses), results on answers with repeated letters, and how much each guess narrowed the remaining words. The last one runs in the browser, so it costs the server nothing. A puzzle's site average appears only after 20 people have finished it.

## 7. Rooms

Everyone in a room gets the same words in the same random order and starts each round together. During a round you see how many guesses friends have used. Their colors appear once you have finished.

![Room states: lobby, countdown, playing, reveal, results](images/room-states.png)

**Set up.** The host chooses:

- **Words:** past puzzles (all years or a range) or dictionary words (Easy, Normal or Spicy, with Normal as the default).
- **Length:** 3, 5, 7 or 10 rounds, default 5.
- **Round limit:** 1, 2, 3 or 5 minutes, default 3.
- **Options:** hard mode, signed-in players only, and "skip puzzles anyone here has finished", which is on by default.

The lobby shows how many words are in the pool. It never drops below 200. This stops a changed page from claiming nearly everything as finished to shrink the pool. The game needs at least two players to start.

**Joining.** Share a link or a six-character code without look-alike letters. Guests can join by typing a name.

**A round.** Six guesses each. It ends when every player who is not marked away has finished, or when time runs out. If only one player is still going and has sent nothing for 45 seconds, their remaining time drops to 30 seconds. Someone who runs out of guesses waits and does not see the answer yet, so they cannot pass it on. The puzzle number and date stay hidden until the reveal, because either one gives away the answer.

**Scoring.** Fewer guesses always beats speed. Speed only separates people who used the same number.

| Result                     | Points                                                 |
| -------------------------- | ------------------------------------------------------ |
| Solved in g guesses        | (7 − g) × 100, plus 0 to 99 for the share of time left |
| Not solved, or out of time | 0                                                      |

A solve in three guesses at the last second scores 400. A solve in four with nearly all the time left scores at most 399. Final ties break by rounds solved, then fewer total guesses, then less total time. An unsolved or missed round counts as 7 guesses and the full time, so giving up early never helps. Anyone still level shares the place.

| Situation                  | Rule                                                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection drops           | The seat and board are kept, and the clock keeps running. Returning restores the exact state                                                                                                                        |
| Gone for 60 seconds        | Marked away. The round stops waiting for them, and they can return at any time                                                                                                                                      |
| Everyone away              | The current round runs out, then the room pauses at the reveal. It closes after 5 minutes and saves finished rounds                                                                                                 |
| Host leaves                | In a game, the longest-connected player takes over after 30 seconds. In the lobby it takes 3 minutes, because phones cut the connection while the host pastes the link. The first host gets the role back on return |
| Only one player left       | They finish the round, then the game ends. It does not count as a win                                                                                                                                               |
| Joining after the start    | They watch, then play from the next round. Missed rounds score 0 and the results say when they joined. In the last round they can only watch                                                                        |
| Room is full               | 8 seats. Away players keep theirs during a game. In the lobby a seat frees after 3 minutes away                                                                                                                     |
| Locked room                | Blocks new people, never someone returning to their seat                                                                                                                                                            |
| Removed by the host        | They leave the standings and cannot return as the same guest or account. The host can lock the room against a new guest name                                                                                        |
| A rejected word            | A short message and a small shake. It does not use a guess                                                                                                                                                          |
| Guess sent as time ends    | The server's arrival time decides                                                                                                                                                                                   |
| Two tabs open              | The newest tab controls the seat. The older one shows "open in another tab"                                                                                                                                         |
| Rematch                    | Same people and settings, and no word already used in this room. If the pool runs short, the lobby asks before reusing words                                                                                        |
| One word under two numbers | The pool is reduced to unique words, so a repeat such as #0 and #1689 cannot come up twice                                                                                                                          |

A past puzzle played in a room gets its own archive mark, "played in a room". It counts as finished for "next unplayed" and "skip". It can still be played solo, but that game earns no points and stays out of solo averages.

**Cheating.** The server holds the word, checks every guess and owns the clock, so a changed page cannot reveal an answer or fake a time. No site can stop someone using a solver on another screen, or joining twice to scout a word. The host sees who is a guest and can require signed-in players.

## 8. Architecture

The browser runs the game, the Worker guards the data, and each live room is its own small server.

![Architecture: browser app, static files, room object, API Worker, D1](images/architecture.png)

**Where guesses are checked.** Solo and room play need different answers:

|                        | Solo archive                                                                                | Rooms                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Checked in             | The browser, then checked again on the server when saved                                    | The room object only                                                                         |
| Why                    | Instant and offline. The answers are already public, so hiding them only prevents accidents | Live competition needs a word nobody has been sent                                           |
| What the browser gets  | A lightly encoded answer pack from the API, so an answer is not visible by chance           | Own colors and friends' guess counts. Friends' colors after finishing, letters at the reveal |
| What the server trusts | The list of guesses, never a claimed score                                                  | Nothing except the typed word                                                                |

**Options compared.** Prices and limits were read on December 31, 2026.

| Option                                            | For                                                                                                       | Against                                                                                                                                             |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare: Workers, D1, Durable Objects (chosen) | One platform. A room is one addressable object with its own storage and timer. Free plan covers all three | Tied to Cloudflare for rooms. A D1 database stops at [10 GB](https://developers.cloudflare.com/d1/platform/limits/)                                 |
| Next.js on Vercel with Supabase                   | Familiar. Full Postgres                                                                                   | Players in one room [can land on different instances](https://vercel.com/docs/functions/websockets), so rooms also need a shared store. Two vendors |
| Convex                                            | Live queries built in, pleasant to write                                                                  | Own database and query style, so harder to leave                                                                                                    |
| Firebase                                          | Mature sign-in and sync                                                                                   | [100 simultaneous connections](https://firebase.google.com/pricing) on the free Realtime Database. Comparisons and rankings are awkward without SQL |
| One Node server with Postgres on Fly.io or Render | Easiest to move anywhere                                                                                  | You run, patch and scale it. A restart drops every room unless you add storage                                                                      |

**What keeps it changeable.** Three boundaries matter more than the framework:

- `packages/core` holds the rules (tile marking, hard mode, scoring, merging) as plain TypeScript with no platform code. The browser, the API and the rooms all use it.
- A **puzzle source** interface hides where words come from. Past puzzles, dictionary words and later custom puzzles are three sources behind the same four functions.
- Room logic is one pure function: state plus event gives new state plus messages. The Durable Object only stores and delivers. Moving rooms to a Node server would replace that shell, not the rules.

[build-reference.md](build-reference.md) has the folder layout, tested database tables, API, live messages and a guide to adding features.

## 9. Hosting and cost

Host everything on Cloudflare. Start free, and pay $5 a month when real use needs it.

| Provider                                                                               | Free                                                                    | First paid step                                                       |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [Workers](https://developers.cloudflare.com/workers/platform/pricing/)                 | 100,000 requests a day, 10 ms of processor time each, static files free | $5 a month: 10 million requests, then $0.30 a million                 |
| [D1](https://developers.cloudflare.com/d1/platform/pricing/)                           | 5 million rows read and 100,000 written a day, 500 MB per database      | Within the $5: 25 billion read, 50 million written, 5 GB              |
| [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) | 100,000 requests and 13,000 GB-seconds a day                            | Within the $5: 1 million requests and 400,000 GB-seconds a month      |
| [Resend](https://resend.com/pricing.md) (sign-in emails)                               | 3,000 a month, at most 100 a day                                        | $20 a month for 50,000                                                |
| [Supabase](https://supabase.com/pricing)                                               | 500 MB, 200 live connections, paused after a week without use           | From $25 a month                                                      |
| [Vercel](https://vercel.com/pricing)                                                   | Personal or [non-commercial use only](https://vercel.com/legal/terms)   | $20 a month for each developer                                        |
| [Convex](https://www.convex.dev/pricing)                                               | 1 million calls, 0.5 GB                                                 | Pay per use past the free amounts, or $25 a developer each month      |
| [Firebase](https://firebase.google.com/pricing)                                        | 100 live connections, 50,000 reads and 20,000 writes a day              | Pay per use, up to 200,000 connections per database                   |
| [Fly.io](https://docs.fly.io/about/pricing)                                            | Short trial only                                                        | From $2.19 a month for the smallest server, managed Postgres from $38 |
| [Render](https://render.com/pricing)                                                   | Free instance with limits                                               | $7 a month for a server, $6 for Postgres                              |

**What it costs as it grows.** These are estimates, not quotes. Each daily player makes 22 requests and 30 row writes, and 30% join one 15-minute room of four.

| Daily players | Rooms a day | Monthly cost, rooms sleeping when idle | Monthly cost, rooms always awake |
| ------------- | ----------- | -------------------------------------- | -------------------------------- |
| 100           | 8           | $0                                     | $0                               |
| 1,000         | 75          | $0                                     | $0                               |
| 10,000        | 750         | $5                                     | $32                              |
| 50,000        | 3,750       | $24                                    | $166                             |

The gap between the last two columns is why rooms must use Cloudflare's sleeping connections and alarms, not running timers. The table leaves out two things. Sign-in email needs a paid plan past 100 codes a day. Database storage past 5 GB costs $0.75 a GB each month, about $4 at 10 GB. At 50,000 daily players the database would pass 10 GB within a year and need splitting by user.

**Free-plan behavior.** When a daily limit is reached, requests fail until 00:00 UTC. Nothing is billed. Solo play keeps working on devices that already hold the app and the pack.

**Domain.** Development can use the free `workers.dev` address. The project's own domain is needed for sign-in emails and the launch. A .com at Cloudflare is [about $10 to $11 a year](https://webfin.org/cloudflare-review/) according to a review site, so confirm it at checkout.

**Protecting staging.** Cloudflare Access can hide the staging site, [free for up to 50 people](https://www.cloudflare.com/plans/sase-zero-trust.md). Use the hostname-based kind, because its Worker-level policies [block live room connections](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).

**Location.** Create the database with the [Asia-Pacific hint](https://developers.cloudflare.com/d1/configuration/data-location/). Rooms start near the person who creates them, and [cannot move afterwards](https://developers.cloudflare.com/durable-objects/reference/data-location/).

## 10. Security and privacy

| Risk                                          | Control                                                                                                                                                              |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stolen session                                | Cookie that scripts cannot read, same-site, encrypted connections only, sessions can be ended from settings                                                          |
| Another site opening a room connection as you | Check the page origin and session before accepting the connection                                                                                                    |
| Guessing room codes                           | About 887 million codes and a limit on joins. The API checks that a code exists before waking a room object                                                          |
| Sign-in code abuse                            | Codes last 10 minutes with 5 tries. Cloudflare Turnstile in front, a cooling-off delay in place of a lockout, and a daily email cap for the whole site with an alert |
| Scripts using up the free limits              | Turnstile and limits on creating guests and rooms, counted by session and address together, since one mobile address can hold many people                            |
| Fake results                                  | The server recomputes every result from the guesses and rejects impossible ones                                                                                      |
| Reading other people's data                   | Every query is limited to the signed-in user or an accepted friend, with a test for each route                                                                       |
| Script injection                              | Names are shown as plain text, and a strict content policy blocks inline scripts                                                                                     |
| Offensive names                               | Blocked-word check, a report button, admin rename                                                                                                                    |
| Flooding a room                               | At most 5 messages a second per player, 1 KB each, then disconnect                                                                                                   |
| Forwarded friend invites                      | Each link works once and expires after 7 days                                                                                                                        |

Cloudflare's built-in limiter is [approximate and per location](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). Use it for general traffic, and keep strict counts for sign-in codes in D1.

Store the minimum: email, name, time zone, settings and game results. Only accepted friends can see a profile, and it can be made private. Export gives a JSON file.

Deletion removes the account and its results, and changes the name to "deleted player" in rooms shared with others. Guest identities unused for 90 days go through the same steps. A room clears its own storage once its result is saved. Weekly exports are kept for 30 days, so a deleted account leaves the last backup within a month. Say this on the privacy page, and publish it with terms before launch.

## 11. Testing and monitoring

- **Rules:** unit tests for tile marking with repeated letters, hard mode, scoring, streaks across time zones and every merge case, in both sync orders. [build-reference.md](build-reference.md) has checked examples.
- **Data:** the first import and the nightly export fail on a missing date, a wrong number, or an answer that is not an accepted guess.
- **API and database:** run against real local D1. For each route, test the owner, a friend, a stranger and nobody signed in.
- **Free-plan fit:** measure sign-in, a 200-game import and room creation against the 10 ms processor limit in phase 0.
- **Rooms:** simulated players that drop, return, send twice, send late, or all vanish at once. Then 50 rooms of 8 for 15 minutes.
- **Whole app:** Playwright on phone and desktop sizes: play, resume, sign in, merge, sign out and in as someone else, join a room, lose the connection, rematch.
- **Pack switch-off:** turn the pack off and confirm that a new visitor, a returning visitor and a room all lose it.
- **Accessibility:** automated checks on every screen, plus one full game by keyboard and one with a screen reader.

Watch five numbers: failed requests, slowest 5% of API calls, share of rooms that finish, reconnect success, and percent of each daily free limit used. Alert at 70% of a limit. Keep a weekly database export, because D1 rewinds only [7 days on the free plan and 30 on paid](https://developers.cloudflare.com/d1/platform/limits/).

## 12. Build order

Sizes are relative to each other, not dates.

| Phase                 | Size | Delivers                                                                                                                                 | Done when                                                                                            |
| --------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 0. Prepare            | S    | Name chosen, workspace and checks set up, checked puzzle file, reviewed word lists, a two-browser room test, processor-time measurements | Two full lists agree on all puzzles, and a test room survives a refresh                              |
| 1. Archive            | L    | Calendar, play, local stats, offline, dark theme, admin page for new days, pack switch, About page and contact address, error alerts     | A guest finds and finishes any date by keyboard, on a phone, and offline. The switch-off test passes |
| 2. Accounts and sync  | M    | Sign-in, merge, sign-out, export, delete, sign-in limits                                                                                 | Every merge rule passes in both orders, and deletion leaves no name or email                         |
| 3. Rooms              | L    | Lobby, rounds, scoring, reconnect, rematch, limits on guests and rooms, report button                                                    | 50 simulated rooms finish with correct scores despite forced drops                                   |
| 4. Friends and boards | M    | Invites, comparison, weekly, average and room boards                                                                                     | A stranger cannot read anything private through any route                                            |
| 5. Analytics          | M    | Trends, opening words, information per guess                                                                                             | Totals match a recount from raw results                                                              |
| 6. Launch             | M    | Domain, load test, accessibility audit, privacy page and terms, light theme polish, optional public board                                | A stranger can play, sign up, export and delete without help, and the switch-off drill works         |

Rooms come before friends because they work for guests. They also set the site apart: the Times already has [friend leaderboards](https://www.today.com/popculture/nyt-multi-game-leaderboard-rcna202155), and no live Wordle rooms were found there. The small room test sits in phase 0 because rooms are the hardest part to get right.

**Smallest version worth sharing:** phases 0 and 1. A basic guest-only room could follow phase 1 directly if rooms are wanted sooner.

**Main risks**

| Risk                         | Early sign                                                | Response                                                          |
| ---------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------- |
| Request to remove content    | A message to the contact address, or a notice to the host | Switch the pack off, reply, and keep the rest of the site running |
| Room bugs under bad networks | Reconnect success below 98%                               | Keep the pure room function and replay recorded rooms as tests    |
| Scope growth                 | Phase 1 keeps gaining features                            | Ship phase 1 to five friends before starting phase 2              |
| Free limits reached          | Alert at 70%                                              | Move to the $5 plan                                               |
| Daily updates forgotten      | A "not added yet" day                                     | Reminder after 48 hours, weekly batch entry                       |

## 13. Open choices for the owner

1. **Name:** anything clear of Wordle and its near spellings, after a trademark search.
2. **Audience:** where most players are, which decides the database location. It is hard to change later.
3. **Rooms sooner or later:** straight after the archive, or after accounts as planned.
4. **Search engines:** the site stays out of search results until launch. Whether to allow indexing after that is open.

## 14. Second review

A separate reviewer, who had not seen how the plan was made, read all three documents, opened the sources, redid the arithmetic and ran the database code. The stack and hosting choice held. The review raised 33 points, and most led to changes.

**What changed**

| Finding                                                               | Change                                                                                    |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| The switch for past puzzles did not stop the answer file being served | The API now hands out the pack and checks the switch. The app deletes its copy            |
| Any second puzzle set would have clashed with past puzzle numbers     | Every puzzle, result and address now carries a pack name                                  |
| Cloudflare Access can block live rooms                                | Not used on the live site. The hostname-based kind is noted for staging                   |
| New days had two sources of truth and needed a deploy                 | The database is the only source after the first load                                      |
| A changed page could shrink a room's word pool                        | A minimum pool size, shown in the lobby                                                   |
| Two people sharing a browser could mix records                        | Separate local storage per account, and a question before merging                         |
| Seeing friends' colors mid-round was worth more than speed            | Only guess counts show until you finish                                                   |
| Room rules had gaps and one contradiction                             | Rules added for away players, solo rooms, late joins, locks, removals, ties and rematches |
| Sync results depended on which device came first                      | Finished games now merge the same way in either order, tested in SQLite                   |
| Imported games lost their dates and streaks                           | The import keeps them, skips unknown puzzles and refuses impossible rows                  |
| Phones had no way to reach settings or sign-in                        | An account button on every phone screen                                                   |
| Word difficulty was missing from room setup                           | Added, with Normal as the default                                                         |
| Limits covered sign-in only                                           | Limits added for guests, rooms and total email                                            |
| Deletion left a name behind in shared rooms                           | Renamed on every deletion path, and backups expire                                        |
| One light-theme color was slightly too faint                          | Orange darkened, now 5.8 to 1 or better on page surfaces                                  |

**Not taken, or only in part**

- **A 30-second cut as soon as one player is left:** taken only when that player has been idle for 45 seconds. Otherwise it would punish someone who is simply thinking.
- **Printing the guess count on every calendar day:** left as hover, long press and screen reader text. Two numbers in a 20 px square are hard to read. Test this with real players.
- **Dropping saved room boards as overbuilt:** kept, because results, history and the "played in a room" mark need them. The public profile and public board settings were removed until phase 6.

**Still unverified**

- All 2,021 answers side by side. 14 were compared, and the reviewer checked several more.
- Whether sign-in and a large import fit the free plan's 10 ms processor limit.
- Google sign-in on a free `workers.dev` address during development.
- The exact .com price, which comes from a review site.
