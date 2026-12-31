# Phase 1: the archive

Goal: a guest finds and finishes any date by keyboard, on a phone, and offline, and the owner can look after the site without a developer.

## Choices that shape the code

| Need | Choice | Reason |
| --- | --- | --- |
| Offline app | One small service worker, written by hand. The build gives it the list of files | It does two things: keep the files of one version together, and answer page loads from them. A library would add a build step and 20 KB for the same |
| Offline puzzles | The pack is kept in local storage by the app, not by the service worker | The calendar is there at once on every visit, and a pack that is switched off can be erased |
| New version | The new files wait until the player taps "Reload", or closes every tab | Swapping files under a running game could break it |
| Owner's page | One secret key, kept with Cloudflare, sent with each request | Accounts come in phase 2. Without the secret the routes do not exist |
| New days | Only the next number can be added, typed twice. An existing day can be corrected | No gap can appear, so no later answer can shift |
| Unlisted answers | The answer of a puzzle is always an accepted guess | New answers may be missing from the word list, and nobody should have to deploy to fix that |
| Statistics | Worked out in the browser from the saved games by one pure function | Nothing to store or sync, and accounts can use the same function later |
| Reports | One table, three a minute from one address and 200 waiting at most, read on the owner's page | A way to reach a person without publishing an address |
| Search engines | Kept out until the owner decides | Easier to open later than to undo |

## Steps

- [x] `core`: statistics, older answers, unlisted answers, which day comes next
- [x] `api`: owner's routes, reports, limits, tests for each
- [x] Offline: saved pack, service worker, install, reload prompt
- [x] Screens: statistics, filters, display settings, two-answer note, About with report form, owner's page, bottom bar on phones
- [x] Browser tests: offline game, switch-off with a new visitor, a returning visitor and a room, owner's page, statistics
- [x] Review, then HANDOFF.md, DEPLOYMENT.md and the other documents

## What the checks found

| Found by | Problem | Fix |
| --- | --- | --- |
| Browser tests | Offline, the page opened but no script did: the server's `Vary: Origin` header hid the files in the cache | Files are looked up whatever their headers |
| Browser tests | The browser's own cache could bring withdrawn puzzles back for five minutes | The app always asks the server, which mostly answers "nothing new" |
| Browser tests | A room with past puzzles could be made while they were switched off, and then not start | Refused when it is made, with other words suggested |
| Review | A missing script was answered with the page, and kept for a year | The Worker decides: a page gets the app, a missing file gets 404 |
| Review | A first visit did not work offline until a reload | The service worker takes on the page at once |
| Review | A tab whose version had been replaced could not load its word list, however often one tried | It offers a reload |
| Review | After a corrected word, calendar, statistics and "Continue" disagreed | One function decides what is finished, from the guesses |
| Review | One "Yes" on the owner's page could also accept a word that is not in the list | The question names every doubt |
| Review | A lost connection brought withdrawn puzzles back into an open tab | "Switched off" is an answer that lasts, not an error |
| Review | A clock set ahead stopped updates, and hours of play in one tab never asked for new days | A time in the future counts as old, and an open page asks every 15 minutes |
| Review | A phone had no way out of a game that could not load | "Go to the archive" beside "Try again" |
| Review | Reports could only be removed one by one, and only 50 were shown | All are shown, with one button to remove them |
| Review | The filter was lost after a game, and two tabs overwrote each other's settings | Both are kept |
| Review | An empty answer replaced the saved puzzles, and a changed security header never reached returning players | Empty answers are ignored, and headers count as a change |

## Measured

| What | Result |
| --- | --- |
| First load, compressed | 121 KB of script, 4 KB of styles, then 23 KB of words for the first game |
| Everything kept for offline play | One build of the site, about 0.6 MB with fonts and icons |
| Database reads for a visit | 1 row |

## Left open

- Nothing has run on Cloudflare itself yet. The rehearsal of the deploy passed.
- Real phones, Safari, Firefox and a screen reader are not tested.
- No automatic alert at 70% of a limit. `DEPLOYMENT.md` says where to look.
- A calendar day that is due but not added looks like a day that has not opened yet. The owner's page shows how many are due.
