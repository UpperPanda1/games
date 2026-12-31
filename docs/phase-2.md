# Phase 2: accounts and sync

Goal: a player signs in and has the same games on every device. Leaving is as easy: download everything, or delete it.

Sync happens only through an account. Games played without one stay in that browser, until the player signs in and chooses to add them.

## Choices that shape the code

| Need | Choice | Reason |
| --- | --- | --- |
| Sign-in | Better Auth with an emailed six-digit code and Google, on the same Worker and D1. Only the five routes the site uses are open | Decided in the plan. The rest of the library's routes stay closed, so nobody can reach a feature that was never tested |
| Guests on the server | Not yet. They come with room history in phase 3 | Rooms already know a player by the seat token, and nothing else needs a guest |
| Sending mail | Resend, behind one function | Cloudflare's own service sends to anyone only on the $5 plan. The function is the only place to change |
| Email codes | Off until the check for robots has its keys | 100 emails a day are free, and one script could use them up for everyone |
| Sync | One route, `POST /api/sync`: send what changed here, get what changed elsewhere | One request for each finished game instead of three, and the server's answer is always the final copy |
| What changed since | A number that rises with every write of one player, not a time | Clocks of servers and devices differ, and a missed row would never be sent again |
| Merge rules | One pure function in `core`, and the same rule in the SQL that writes. A test compares them on every kind of case | The SQL decides at the moment of writing, so two devices cannot race |
| Local copies | Separate keys for each account. Every unsent game carries a mark | Two people can share a browser, and a closed tab loses nothing |
| Offline | The browser remembers who is signed in | The right games show at once, without a network or a request |
| Visitors without an account | No extra request while they play. Only the About page, for its form, and the account page ask who is there | Most visitors never sign in |
| Statistics | Still worked out in the browser | The games are there already. Totals on the server come with the boards in phase 4 |
| Personal data | Email and name only. No address, no browser name, no Google tokens, no picture | What is not stored cannot leak |

## Merge rules

| Two copies of one puzzle | What stays |
| --- | --- |
| One finished, one in progress | The finished one |
| Both finished | The one finished earlier. At the same moment, the one with fewer guesses, then by the alphabet, so that the order of sending never matters |
| Both in progress, one continues the other | The longer one |
| Both in progress, different guesses | The one that reached the server first |

## Steps

- [x] `core`: merge rules and checks on an uploaded game, tested in both orders
- [x] `api`: tables, sign-in routes, limits on codes, clean-up job
- [x] `api`: sync, name, export, deletion, and what happens to results when a word is corrected
- [x] `web`: games per account, sync, account page, import, sign-out
- [x] Turnstile for codes and reports, active once its keys are set
- [x] Privacy page
- [x] Browser tests: sign in on two devices, import, conflict, sign-out, deletion
- [x] Measure processor time for sign-in, a session check and 200 games
- [x] Review by a second reader, fixes, then `DEPLOYMENT.md`, `HANDOFF.md` and `CLAUDE.md`

## What the second reviewer found

No way into someone else's account and no lost games, but 17 flaws. All are fixed.

| Problem | Fix |
| --- | --- |
| After the owner corrected a word, a finished game that was never sent went back and forth without end | The server's answer is final for every game in the request |
| A stranger could use up the codes of any mailbox, at no cost | The sender's own limits come first, and a limit for sender and mailbox together lies below the one for the mailbox |
| One IPv6 connection counted as thousands of senders, and could use up the emails of a day | It counts as one, and emails need the check for robots |
| After switching accounts in one browser, the second one's games did not load | A sync for another account waits its turn and then runs |
| The first signed-in request on a new server took about 60 ms and 13 extra queries | The library loads when the server starts, and its check of the tables is off |
| A deletion that worked could look failed | The browser lets go of the account first, and asks who is there after |
| "On all devices" was not true for a device that is offline or open | The text says what happens, and the other device can remove everything |
| Without the script of the check for robots, the button stayed dead | It says so, and can try again |
| Over plain http, the session cookie travelled in the open | The API answers only over https. The pages need Cloudflare's "Always Use HTTPS", see the deployment guide |
| Other devices never heard about results that were judged again | They get a new revision |
| Smaller ones | A code step that survives a reload, a button for a new code, honest messages when saving fails, the account's name in rooms, one rule for long names, the focus for screen readers, a date for deleting backups |

Then a fresh reader checked the fixes, and again found no way into someone else's account. Eight smaller flaws, all fixed, each with a test that failed first except for the third:

| Problem | Fix |
| --- | --- |
| With two tabs open, a corrected word could still make the sync run without end | The game screen no longer changes a game that the server has judged |
| Visitors on IPv6 sent a cut address to the check for robots | It gets the whole one |
| With `http://` the page opens, but its puzzles do not load | The deployment guide says that the setting for https is required |
| After setting the database back to an earlier day, browsers believed that lost games were saved | The server's lower revision tells them, and they send those games again |
| The name of the last player was filled in for the next one in the same browser | It goes with the account |
| A late answer could bring back an account on screen after signing out | Signing in or out cancels older questions |
| A game added to the account lost that mark with its next guess | The mark stays |
| "On all devices" could claim success without a session | It says that you have to sign in again |

Logs no longer keep each request, because those hold network addresses, and the privacy page names two more things that are stored.

The browser tests found one more: starting the check for robots again after it failed at once kept the first failure.

## Measured

On this project's computer, in Cloudflare's runtime. Not yet on Cloudflare itself.

| What | Result |
| --- | --- |
| Checking 200 sent games, all hard mode with six guesses | about 2 ms, 7 ms the first time |
| Who is signed in | about 2 ms more than a request for the puzzles |
| All 2,000 games for a new device | 115 KB before compression, in one request |
| Loading the sign-in library | about 50 ms when a server starts. The limit for starting is 1 second |
| First load of the site | 123 KB of script, 2 KB more than before. The account page adds 3 KB when opened |

## Left open

- Real Google, Resend and Turnstile: tested with stand-ins only.
- Processor time of a sign-in on the free plan, which can only be seen after a deploy.
- Settings do not travel with the account, because a phone and a computer often need different ones.
