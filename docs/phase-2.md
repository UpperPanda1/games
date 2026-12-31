# Phase 2: accounts and sync

Goal: a player signs in and has the same games on every device. Leaving is as easy: download everything, or delete it.

Sync happens only through an account. Games played without one stay in that browser, until the player signs in and chooses to add them.

## Choices that shape the code

| Need | Choice | Reason |
| --- | --- | --- |
| Sign-in | Better Auth with an emailed six-digit code and Google, on the same Worker and D1. Only the five routes the site uses are open | Decided in the plan. The rest of the library's routes stay closed, so nobody can reach a feature that was never tested |
| Guests on the server | Not yet. They come with room history in phase 3 | Rooms already know a player by the seat token, and nothing else needs a guest |
| Sending mail | Resend, behind one function | Cloudflare's own service sends to anyone only on the $5 plan. The function is the only place to change |
| Sync | One route, `POST /api/sync`: send what changed here, get what changed elsewhere | One request for each finished game instead of three, and the server's answer is always the final copy |
| What changed since | A number that rises with every write of one player, not a time | Clocks of servers and devices differ, and a missed row would never be sent again |
| Merge rules | One pure function in `core`, and the same rule in the SQL that writes. A test compares them on every kind of case | The SQL decides at the moment of writing, so two devices cannot race |
| Local copies | Separate keys for each account. Every unsent game carries a mark | Two people can share a browser, and a closed tab loses nothing |
| Offline | The browser remembers who is signed in | The right games show at once, without a network or a request |
| Visitors without an account | No extra request at all | Most visitors never sign in |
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

- [ ] `core`: merge rules and checks on an uploaded game, tested in both orders
- [ ] `api`: tables, sign-in routes, limits on codes, clean-up job
- [ ] `api`: sync, name, export, deletion, and what happens to results when a word is corrected
- [ ] `web`: games per account, sync, account page, import, sign-out
- [ ] Turnstile for codes and reports, active once its keys are set
- [ ] Privacy page
- [ ] Browser tests: sign in on two devices, import, conflict, sign-out, deletion
- [ ] Measure processor time for sign-in, a session check and 200 games
- [ ] Review by a second reader, fixes, then `DEPLOYMENT.md`, `HANDOFF.md` and `CLAUDE.md`
