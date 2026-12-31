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
| Reports | One table and a daily limit, read on the owner's page | A way to reach a person without publishing an address |
| Search engines | Kept out until the owner decides | Easier to open later than to undo |

## Steps

- [ ] `core`: statistics, older answers, unlisted answers, which day comes next
- [ ] `api`: owner's routes, reports, limits, tests for each
- [ ] Offline: saved pack, service worker, install, reload prompt
- [ ] Screens: statistics, filters, display settings, two-answer note, About with report form, owner's page, bottom bar on phones
- [ ] Browser tests: offline game, switch-off with a new visitor, a returning visitor and a room, owner's page, statistics
- [ ] Review, then HANDOFF.md, DEPLOYMENT.md and the other documents
