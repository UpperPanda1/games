# Phase 8: a landing page, and 2048 checked from top to bottom

Asked for by the owner on January 2, 2027. The launch moves to phase 9.

1. 2048 checked from top to bottom: whether it does what it should, is as quick as a native app, and is light on the battery.
2. A landing page, simple and modern, to choose a game. Two big square icons, and each game at its own address.
3. The steps that cannot wait, and their fixes.

## The landing page

```
Phone                     Desktop
┌────────────────────┐    ┌────────────────────────────────────┐
│   Choose a game    │    │                                    │
│   ┌────────────┐   │    │           Choose a game            │
│   │  W  O      │   │    │   ┌──────────┐    ┌──────────┐     │
│   │  R  D      │   │    │   │  W  O    │    │  2  0    │     │
│   └────────────┘   │    │   │  R  D    │    │  4  8    │     │
│    Word archive    │    │   └──────────┘    └──────────┘     │
│   ┌────────────┐   │    │   Word archive        2048         │
│   │  2  0      │   │    │                                    │
│   │  4  8      │   │    │                                    │
│   └────────────┘   │    │                                    │
│        2048        │    │                                    │
│   About  Privacy   │    │           About  Privacy           │
└────────────────────┘    └────────────────────────────────────┘
```

- Each icon is four tiles in the colors of its game. Tiles are the ornament of this site, and nothing else is drawn. They follow the theme and the color scheme, because they are made of the page's own colors and not of a picture.
- The whole square with its name is one link. It is as large as the window allows, up to 320 px, and nothing scrolls from 320 x 480 on.
- It has no bars. The name at the top left of each game leads back, under "All games".
- It asks the server for nothing.

## Addresses

| Address | Leads to |
| --- | --- |
| `/` | The landing page |
| `/words` | The newest word puzzle, as `/` did before |
| `/words/archive`, `/words/play/past/5`, `/words/r/K7MPQ2` and so on | Every page of the word game |
| `/2048` and below | As before |
| `/admin` | As before, since it belongs to the site and not to a game |
| `/archive`, `/play/past/5`, `/r/K7MPQ2`, `/friends?add=ana`, `/?m=2024-05` and every other old address | The same page under `/words`, with all that follows the address |

## Choices

| Need | Choice | Reason |
| --- | --- | --- |
| The address of the word game | `/words` | The rules keep "Wordle" out of names. The code calls the game this already |
| Old links | The page itself leads on, the server does not | It works offline, and costs no request. The server sends the same file for every address anyway |
| Saved games, settings, seats in rooms | Untouched | They belong to the site's address, not to a path |
| The name on the landing page | None, only "Choose a game" | The site's name is the owner's, and "Word archive" now names one of two games |
| The installed app | Opens the landing page. A long press on its icon offers both games | The start address stays `/`, so nobody has to install it again |
| Another game, one day | One entry in `GAMES` in `games.ts` with its address and the four letters of its icon, and its colors in `home.module.css` | The landing page, the switch and the menu are made from that list |

## 2048 from top to bottom

**What was checked, and held up**

| Part | How | Result |
| --- | --- | --- |
| Rules | 200,000 random boards and 1,500 whole games against a second, plain implementation | No difference in slides, scores, ends or replays. 9.8% of new tiles are a 4, and they are spread evenly |
| Animation | After each of 182,800 moves, the tiles that are drawn against the board | Always the same, and no key twice |
| Rooms | 7,252 random games in all modes, with lost connections, lots that come late, leaving, removing, and days of waiting | No board number that gets out, no alarm in the past, no board that differs between the player and the room |
| Screens | The browser tests, now also in the engines of Safari and Firefox | All pass |

**Measured** on GitHub's computers, with Chromium slowed down four times, which is close to a cheap phone:

| | Before | After |
| --- | --- | --- |
| From the key to the picture | 16 ms in the middle, 24 ms for the slowest 5% | The same |
| Frames that came late in a minute of play | 0 to 2 of 1,000 | The same |
| Script for one move, also after 5,000 moves and with 1,000 saved results | 1 to 3 ms | The same |
| Memory over 2,000 moves | 3.2 to 4.2 MB, no parts of the page left behind | The same |
| 2048 while nobody plays | No timer, no frame, no request | The same, and a test holds it |
| Room with a clock, in 24 seconds | 97 wake-ups, 60 ms of script | 24 wake-ups, 23 ms |
| Room, signs of life | 180 an hour | 72 an hour |
| Opened again | Under 0.3 s until the board is there | The same |

So it was quick before, and the solo game costs nothing between moves. What was left to gain was in the rooms.

**What was wrong, and is fixed**

| Found | Now |
| --- | --- |
| A quick flick could be lost, when the finger was up before the browser had told of 24 px | The way is looked at once more when the finger goes up |
| The clock of a room drew itself four times a second | Once, exactly when the number changes |
| Every open room kept the radio of a phone awake with a sign of life every 20 seconds | Every 50 seconds. A dead connection still shows within ten seconds when something is sent |
| Someone whose phone vanished before its first sign of life was never taken for gone | Any message counts as a sign, the first one too |
| A swipe down above the board could load the page again, on Android | Pages with a game cannot be pulled |
| In light mode the bar of the browser stayed dark | It has the color of the page |
| The page Friends of 2048 still said "for now with words" about rooms | Gone |

**Tried, and taken out again:** tiles that slide by lengths instead of percent, and a hint to the browser to keep each tile apart. Both made no difference in what a move costs (about 40 ms of work on the slow processor, all frames of the animation together), and the first let tiles drift when the window changed its size.

## What the second reader found in the finished work

Nine points, none about a lost game or a wrong score. All are fixed, each with a test where one was possible.

| Finding | What changed |
| --- | --- |
| Whoever has the site on the device from before gets "There is no such page" for a link to `/words/…` or `/2048/…` | The new version takes over at once in this one case, and opens the address again |
| The place on a page was lost on the way through the landing page | One part around all pages keeps it |
| A room that never answers was noticed after a minute | After ten seconds |
| Pages that cannot be pulled also lost the swipe back of a touchpad | Only pulling down is off |
| `/Words/…` opened, but the page did not know its game | Capitals make no difference anywhere |
| Tiles drifted when the window changed its size | The slide goes by percent, as before |
| "About this site" spoke of the word game only | It names 2048 as well |
| Two icons and the text need 30 px more than a window of 320 x 480 has | Smaller icons there |
| Statements in the documents that were too wide or out of date | Corrected |

## Steps

- [x] 1. 2048 measured before any change, and its rules and rooms tried with random games
- [x] 2. The word game at `/words`, old addresses lead on
- [x] 3. The landing page, in dark, light, both color schemes and high contrast, on ten window sizes
- [x] 4. Fixes for 2048, each with a test
- [x] 5. Browser tests in the engines of Safari and Firefox, on GitHub with every push
- [x] 6. A second reader attacks the finished work
- [x] 7. All documents

## What comes next, in this order

| Step | Whose | Why now |
| --- | --- | --- |
| Release phases 5 to 8: `pnpm live:backup`, `pnpm live:migrate`, `pnpm live:release` | Owner | Nothing of 2048, its rooms or the landing page is online yet |
| A look at the real phone: a few games of 2048, one room with a friend, and turning the phone | Owner | The one thing that no test here can do |
| The name of the whole site | Owner | "Word archive" is the name of one of two games now, and still that of the installed app |
| Two free keys for the check for robots, before many people come | Owner | Without them the report box can be filled by a script |
| Processor time of sign-in, sync and rooms on Cloudflare itself | After the release | Only the live site can show it |
| Phase 9: the launch | | See section 12 of [plan.md](plan.md) |

## Left open

- Real phones, and a screen reader by ear. The engine of Safari was tested on Linux, which is not an iPhone.
- On a first visit the page is as large as before: 133 KB of script, compressed, nearly all of it the libraries for the page, its addresses and its data.
