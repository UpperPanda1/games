# Phase 5: up to date, compared and analyzed

Asked for by the owner on January 1, 2027:

1. The latest puzzle shows as soon as the site has it. #2021, added on `/admin`, did not.
2. The job that adds days is checked and works by itself.
3. One leaderboard compares all friends on every figure, in place of a page for each friend.
4. A zoom for the board and the keyboard, on desktops only.
5. Analytics, as in the plan, without bloat.

A second reader went through the plan before any of it was built, to cut what nobody would miss. The cuts stand under "Put off".

## Why #2021 did not show

Nothing was broken. The code held every day back until 12:00 UTC of the next day, when the date has ended everywhere. So #2021 (December 31) was saved and would have shown at 12:00 UTC on January 1.

## Choices

| Need | Choice | Reason |
| --- | --- | --- |
| A new day | Everyone gets it from the moment it is stored. A day can be stored once it has begun anywhere on Earth | The owner wants to be up to date, and the number in the address already says which day it is |
| Rooms | Still draw only days that have ended everywhere | A friend may have today's puzzle still to play. That was a rule of rooms, and nobody asked to change it |
| The browser's copy | `/admin` renews it after a change. A link to a newer day asks the server once. The first page always asks, and waits up to 1.5 seconds | A copy counts as new for 5 minutes, and "There is no puzzle here" would be wrong |
| Where days come from | Two public lists on GitHub, either of them | One is half a day late and has nine gaps, the other has one. Waiting for both made 94 of 95 runs fail in a replay |
| When the lists differ | Nothing is added, and the message names the day, never the words | A wrong word in everybody's archive is worse than a late one |
| How often | Every hour. Only the run at 0:17 UTC fails when a day is missing | A mail every hour for one missing day would be ignored |
| The leaderboard | One table: points this week, average, solved, success, best streak, rooms won. A press on a heading ranks by it | Everything about everyone is in one view, and the figures were on the server already |
| The page for one friend | Gone, with its route and its query. Its address leads to the board | The owner prefers one board to pairs |
| Zoom | Steps of 100 to 200%, and only those at which nothing scrolls | The game fills the window exactly. A step that makes it scroll would be worse than none |
| Average over time | The last 30 games, as one line, from 31 games on. A loss counts as 7 | Fewer games jump too much |
| First words, repeated letters | Two short tables, from 5 games on for each row | Fewer games say more about luck |
| Words left | One line under a finished puzzle, counted in the list of accepted words | No list of likely answers that could be mistaken for a hint |

## Steps

- [x] A day shows at once, rooms wait (`dates.ts`, `packs.ts`, `room-words.ts`)
- [x] The hourly job (`data/scripts`, `.github/workflows/add-days.yml`)
- [x] The leaderboard (`leaderboard.tsx`)
- [x] The zoom (`zoom.tsx`)
- [x] Analytics (`analysis.ts`, `trend.tsx`, `stats.tsx`)
- [x] A second reader attacks the finished work
- [ ] The owner releases, and starts the job once by hand

## How it was checked

- **New day:** tests for the pack, a link to a day that the device does not know yet, and rooms. The first two fail without the change.
- **The job:** run against a local site, where it added #2015 to #2021 and then had nothing to do. Replayed hour by hour over July 8 to January 1 with the real history of both lists: never stuck, no false alarm, each day there about eight hours after it ended.
- **Zoom:** measured in a WebKit browser at eight window sizes. Tiles are exactly 72, 79, 90, 108, 126 or 144 px high, and nothing scrolls. In a live room too.
- **Analytics:** 2,000 games against a plain recount. The screens with 0, 29, 31 and 2,000 games, at 360 and 1,280 px, dark and light.
- **The result screen** at 360 x 640 and 375 x 553: still no scrolling with the new line, also on a day with two answers.

## What the second reader found

Nothing critical. Eleven flaws, and one more in the pictures afterwards. All are fixed:

| Finding | What changed |
| --- | --- |
| In windows below 560 px the result no longer fit with its new line | Smaller gaps there, and of two lines only the older answer |
| The zoom buttons moved with every step, so the next click hit "Zoom out" | The row at the top keeps its width, in the game and in rooms. A browser test holds the buttons in place |
| One broken entry in a list stopped the job for both lists | Broken entries are skipped |
| The first page could open yesterday's puzzle for 5 minutes after a new one came | It always asks first |
| The alarm went on for 14 days after the owner had settled a difference, and hid a missing day | It looks back 3 days, and names both problems |
| A dash in place of a place was explained wrongly on Mondays | Nobody without a place has a dash there any more |
| A confirmed word that is not in the word list ended with "0" words left | It counts as 1 |
| On phones, names of the leaderboard lay over the bar at the bottom. The pictures of GitHub's browser tests showed it | They go under it now, and a browser test looks there |
| Smaller ones | One request in place of two for a link to a new day. "today" works in the jump box, as "yesterday" did. Two wrong lines in the documents, and a test that could fail by chance |

## Put off

| What | Why |
| --- | --- |
| More room options, a shorter wait for the last player, limits by person, the test with 50 rooms | No room has shown a need yet |
| Site average of a puzzle | Needs 20 people who finished the same one |
| Average over 100 games, comparing with a solver | One line says enough |
| A search or filter for the leaderboard | Circles of friends are small |

## Left open

- The lists know a day's word only after the day. So the site is one day behind, unless the owner adds today's word on `/admin`.
- The job has not run on GitHub yet, because it needs the owner's two settings there.
