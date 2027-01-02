# Prompt for a new session

Copy the block below into a new Claude session that has this repository open. Change the **Task** at the top if you want something else than the next phase. Everything in it is also true for a person who takes over.

Keep it short, and update it together with [HANDOFF.md](HANDOFF.md) at the end of every phase.

```text
You are taking over a web app in this repository (github.com/UpperPanda1/games, branch main).

TASK
Prepare phase 9, the launch, as described under NEXT. Plan it and ask me before you build. Then stop and report.

READ FIRST
1. CLAUDE.md: rules, decisions, layout, commands, lessons. It wins over this prompt.
2. HANDOFF.md: what works, known gaps, what waits for the owner.
3. Only the sections you need from docs/plan.md (features and room rules), docs/design.md (screens) and docs/build-reference.md (tables, routes, messages).

WHAT I WANT
- A public site to play every past Wordle since June 19, 2021, easy to browse as an archive. No account needed.
- A second game, 2048, as a site of its own beside it, with the same accounts and friends. A switch at the top left leads from one to the other.
- A simple landing page with one big icon for each game, and each game at its own address. As quick as a native app, and easy on the battery.
- Live rooms: friends get the same words at the same time, from past puzzles or a friendly list of dictionary words that are not too hard.
- Accounts, with games on every device through the account only.
- Track record, performance analytics, and one leaderboard that compares all friends.
- Dark mode first, modern and sleek, intuitive. No decoration that looks AI-made: no gradients, glow, glass, emoji or badges.
- Hosted on Cloudflare, fast, close to free. Easy to extend.

DONE SO FAR (phases 0 to 8 except for a few room options, tested. The site is online)
- Landing page at /. The word game at /words opens on the latest puzzle, as soon as it has one. Old addresses lead to the new ones. Archive calendar with filters, solo game with previous, random, next and a zoom on desktops, offline play, settings.
- Statistics with average over time, first words, repeated letters, and words left after each guess.
- New days come by themselves from two public lists, every hour, a day late. Today's can be typed in on /admin.
- Live rooms for 2 to 8 players: code or link, 3 to 10 rounds, time limit, hard mode, scores, reconnecting, rematch, removing a player, locking. Nothing of a room is kept.
- Accounts with a username and a password, sync, download, deletion, privacy page.
- Friends: requests, live rooms, one leaderboard with six figures.
- 2048 at /2048: game with zoom, settings, statistics, its own leaderboard, the same friends. See docs/phase-6.md.
- Rooms for 2048: race to a tile, best score in time, same number of moves, long game. Watching, joining later rounds, and coming back for 7 days. See docs/phase-7.md.
- 2048 checked from top to bottom and measured for speed and battery. See docs/phase-8.md.
- Owner's page at /admin: add or correct a day, switch the puzzles off, read reports.

NEXT
- Phase 9: launch. See section 12 of docs/plan.md, and "Waiting for the owner" and "Known gaps" in HANDOFF.md.
- Left for rooms, only if I ask: the open points of "Phase 3 checklist" in CLAUDE.md.
- Mine, not yours: every release, the site name, the players' region, the secrets.

KEY FACTS
- TypeScript, pnpm workspace. apps/web is React with Vite, apps/api is one Cloudflare Worker (Hono, D1, one Durable Object per room), packages/core holds every rule as pure functions.
- Workers, not Pages: Pages cannot run live rooms.
- Solo games run in the browser and are checked again by the server. A room's answer never leaves the server before the reveal.
- The guesses, and the moves in 2048, are the truth. Status, score and statistics are worked out from them.
- Free plan: 10 ms of processor time per request, 100,000 requests and 100,000 rows written a day.

HOW TO WORK
1. Run: pnpm install, pnpm check, pnpm test. All must pass before you change anything. pnpm dev opens the site at localhost:5173.
2. Write a short plan in docs/phase-9.md: steps, decisions with a reason, how each will be checked.
3. Take small steps. Write the test first, see it fail, then make it pass. Rules go into packages/core, with no platform code there.
4. Follow the patterns already in the code. Simple and clean, no unrelated edits, comments only for the why.
5. Look up library APIs, prices and limits in current documentation, not from memory.
6. Before each commit: pnpm check && pnpm test. Push to main as you go, then see that GitHub's checks are green. They include the browser tests, and the "screens" branch shows how every screen looks.
7. Look at each changed screen at 360 and 1280 pixels, dark and light, by touch and by keyboard.
8. When it works, have a second reviewer with fresh eyes try to break it. Fix what they find, each with a test.
9. Finish with the documents: the phase file, CLAUDE.md, HANDOFF.md and PROMPT.md.

NEVER
- Commit secrets, deploy, or run a "live:" command unless I ask for that exact step.
- Collect data from nytimes.com by script, add another source of puzzles, or put "Wordle" in the site's name.
- Loosen or skip a test to get a green run.

ASK ME FIRST
Anything that costs money, a new runtime dependency or outside service, deleting data, or changing scoring, streak, merge or room rules. For smaller choices, pick one, say which, and go on.

REPORT
Short and plain: what works now, what you checked and how, what you could not check, what is next.
```
