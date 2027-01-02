# Phase 6: 2048

Asked for by the owner on January 2, 2027. The launch moved on. Rooms for 2048 became phase 7.

1. A second game, 2048, as a site of its own beside the word archive, in the same app and with the same accounts and friends.
2. A switch between the two at the top left, and in the menu on phones.
3. A normal 2048 screen with a zoom, smooth and light animation, and settings that fit it.
4. Statistics: best score, highest tile, scores over time.
5. A leaderboard of friends, and the screen for adding friends. Rooms come later.

## What the player gets

| Address | Screen |
| --- | --- |
| `/2048` | The game. Opens where you left off |
| `/2048/stats` | Figures, scores over time, best games, highest tiles |
| `/2048/friends` | The friends page with the 2048 leaderboard |
| `/2048/settings` | Settings for 2048, and those that hold for both games |
| `/2048/account`, `/about`, `/privacy` under `/2048` | The same account, and pages about the site, inside the 2048 frame |

Every old address keeps its meaning. `/` still leads to the newest word puzzle.

**The switch.** The name at the top left becomes a button with an arrow: "Word archive ▾" or "2048 ▾". It opens a short list of both games, with the current one marked. The bars, the title and the sections after it belong to the chosen game. A phone shows the same button at the top left. Where a word puzzle hides the bars, the menu has both games at its top. Switching stays on the same kind of screen: from statistics to statistics, from friends to friends. From anywhere else it leads to the game itself, to the puzzle that was open last. Both games are saved at every move, so nothing is lost.

**The address decides the game,** and nothing else does. There is no hidden "last game", so a reload, a bookmark and two tabs always agree. Shared pages therefore have an address in each game.

**The game screen, from the top:** score, best score and "New game" in one row. Below it one line of text (what to do, that 2048 is reached, that no moves are left) with the zoom beside it, or "Copy result" at the end. Then the board: 460 px at most, times the zoom, or what the window leaves. Nothing moves when the game ends. 2048 needs no keyboard on screen, so on phones both bars stay, and the switch with them. Only in windows below 480 px of height, such as a phone on its side, the bars hide, the score stands beside the board, and the menu leads on.

- **Input:** arrow keys or WASD, a swipe or a drag anywhere on the playing area (it acts as soon as the finger has moved 24 px, once for each touch), or four buttons. The buttons are always there for screen readers and the Tab key, and the settings can show them to everyone. The page does not scroll under a swipe, but two fingers still enlarge it. Keys with Ctrl, Cmd or Alt, and those typed into a field or an open menu, are left alone.
- **Screen readers:** each row of the board has a label, and one line says what a move did: "Left. Made 16. New 2 in row 3, column 1. Score 240".
- **Animation:** tiles slide for 100 ms, then a joined tile grows by 8% and back, and a new one appears, each in 120 ms. Only `translate`, `scale` and `opacity`, in CSS, with no timers and no script per frame. A new move during an animation starts at once from where the tiles are. Tiles that were joined stay under the new one until the next move. With reduced motion, or switched off in the settings, tiles jump.
- **Tiles:** one row of colors from gray over yellow to green (or over blue to orange, in the other color scheme). Every number reaches 4.5 to 1 in dark and light, which a test holds. The number is always there, so color is never the only signal.
- **Reaching 2048** does not stop the game. The line above the board says so, and play goes on.
- **New game** asks first if the game has a tile of 128 or more, because the game then ends and counts.
- **The end:** the line says so, with "Copy result" beside it, and "New game" becomes the main button.

**Settings:** colors, color scheme, contrast (for both games, as now), and for 2048: animation on or off, buttons for moving on or off. The zoom has a setting of its own, because 125% means another size here. The word settings (wrong place, keyboard, hard mode) stay on `/settings`.

**Statistics:** best score, highest tile, average score, all points together, games, how often 2048 was reached. Then scores over time (each game, and the average of the last 10), the five best games, and how many games ended at which highest tile.

**Leaderboard:** best of this week, best score, highest tile, average, games. Only games that have ended count. The week goes by the time the server got a game, and games from before the account have no place in it, both as for words. A press on a heading ranks by it, as for words. An average needs 10 games.

## Choices

| Need | Choice | Reason |
| --- | --- | --- |
| Trusting a score | The browser sends the number of the game and its moves. The server plays them again and works out score, tile and end | Same rule as for words: the moves are the truth. A made-up score cannot be sent |
| New tiles | Drawn from the game's own random number (64 bits) and the count of tiles so far, by one pure function in `core` | The server must get the same tiles. It works offline, and a later room can give everyone the same tiles |
| What it cannot stop | A program that plays well, or that looks ahead because the tiles can be worked out | Nobody can, without a server round trip for each move, which would end offline play. The board is only among friends |
| Cost of a check | On a server that has just started, 1,000 moves (a 2048 tile) take about 2.5 ms, 5,000 about 4 and 20,000 about 8, measured here in Node | Below the 10 ms of the free plan. A game ends at 20,000 moves, which is past the 32,768 tile. One request carries 3,000 moves, or one longer game alone. Short games go first, so a long one never holds them up |
| Form of the moves | One letter each: `u r d l` | 1 KB for a 2048 tile. Packing them would save two thirds and cost clarity |
| The number of a game | 16 hexadecimal letters, always as text | As a number it would lose digits in JSON, and two devices would draw different tiles. The way tiles are drawn can never change after the release, so a test holds a known game |
| What the server keeps | The moves of an open game. Of one that has ended only the result: score, tile, number of moves, time | It judges each game once, when it comes in. So a whole record stays small, and one account cannot fill the database |
| Which game is the current one | The open one with the latest move. Others stay open, and the screen offers them before a new game begins and after one ends | No extra state |
| Two copies of one game | Once the server has a game that is over, nothing replaces it. Otherwise more moves win, and with equal moves the one that has ended | An old copy on another device can neither improve a finished game nor replace a longer one. Like the word rule, it depends on what reaches the server first: a laptop that is ahead without a connection loses its game if the phone finishes an older copy of it and is heard first |
| A game that was put away | Counts if it reached a tile of 128, like a game that is over. Below that it leaves no trace in the figures | False starts would spoil every average |
| What the browser keeps of a finished game | The result. The moves too, until the server has had them for 30 days, and for guests | If the database is set back, the browser sends again what was lost, as with words. Storage in a browser ends at about 5 MB |
| Tables | `games_2048` and `tallies_2048`, in a new migration that only adds | `results` is built around puzzles and guesses. Changing it would touch every word game |
| Route | `POST /api/sync/2048`, with the same body and answer as the word sync, and `GET /api/friends/boards/2048`. Friends, requests and live rooms come from `GET /api/friends` as before | Old pages keep working while the new ones arrive. Friends have one source |
| Two syncs at the start | Each game asks the server only on its own pages, or when it has something to send | One request for each visit, as before |
| A move in the browser | Writes one key. Open games are kept apart from ended ones, and other tabs read only the key that changed | The list of all games is not touched 5 times a second |
| Two tabs with one game | Before a move, the tab reads the saved game. If it is not what this tab knows, it takes that over in place of the move | A tab that slept would overwrite a longer game |
| Limit for one account | 2,000,000 moves a day, and each game counts as 1,000 at least | More than anyone can play |
| Code | 2048 screens load when they are opened. Rules in `packages/core/src/2048`, screens in `apps/web/src/2048` | The first word page stays as small as it is |
| Undo | Left out | It would make scores on one board incomparable. Easy to ask for later |
| Dependencies | None new | |

## Rooms, later

Nothing is built for them, and nothing is in their way:

- The rules are pure and the tiles follow from the game's number, so a server can hand one number to everyone and check each move.
- `Position` and `move` are all that a room object needs. It would be a Durable Object class of its own, because the states of a word room do not fit.
- A section is one line in `apps/web/src/app/games.ts`, and `/2048/rooms` is free.

## Steps

Each is a commit that leaves the site working. Tests come first.

- [x] 1. **Rules** (`core`): slide, tiles, replay, end. Checks: known boards, one join per tile and move, the same game twice gives the same tiles, 10% fours, time for 30,000 moves
- [x] 2. **Exchange** (`core`): encode, decode, settle, the rule for two copies. Checks: every pair in both orders, damaged lines, impossible moves are cut off
- [x] 3. **Figures** (`core`): statistics, moving average, board of friends. `rank` takes any figure
- [x] 4. **Server:** migration, sync, board, export, deletion, and the note about the migration in the release steps. Checks: owner, friend, stranger, nobody. The SQL rule against the one in `core`. Rows read
- [x] 5. **One sync for both games** (`web`): `sync.ts` takes what differs as an argument. No change in behavior, and the old tests stay as they are
- [x] 6. **Saved games of 2048** (`web`), and account page, sign-out and adding old games for both
- [x] 7. **The frame:** `games.ts`, the switch, the menu, routes, footer
- [x] 8. **The game screen:** board, input, animation, zoom, colors, settings
- [x] 9. **Statistics and friends**
- [x] 10. **Browser tests and pictures** at 360 and 1,280 px, dark, light and high contrast, by key, swipe and button. The accessibility check on each screen
- [x] 11. About, privacy, all documents
- [x] 12. A second reader attacks the finished work

## Cost

A finished game is one request and about 3 rows written (the row, its index, the daily count). An unfinished one is sent when the page is hidden, 3 to 4 rows each time. 1,000 players who finish 5 games and hide the page 10 times a day use about half of the free 100,000 rows.

## What the second reader found in this plan

Twenty points, before any code. The plan above has them in it.

| Finding | What changed |
| --- | --- |
| An old copy on a phone could replace a better game | The rule for two copies |
| A database that was set back would lose finished games for good | The browser keeps their moves for 30 days |
| The answer for a new device could pass D1's limit, and one account could fill the database | The server keeps only results of ended games. A limit by moves |
| The time for a check was measured on a warm server only | Smaller limits, and long games last |
| A 64-bit number loses digits in JSON | Text everywhere |
| Nothing was said about screen readers and people who cannot swipe | Labels, a spoken line, and buttons that are always there |
| The board did not fit a low window, and the end of a game moved it | A layout for low windows, and no new row at the end |
| A zoom does nothing to a board that fills the window | 460 px at most, times the zoom |
| Swipes outside the board would have scrolled the page | One area for both |
| Links inside shared pages led back to the word game | One helper for every link, and a browser test that follows them |
| Removing an account, and saving at every move, were copied from the word game without a second thought | Named in "Choices" and step 6 |
| A tab that slept could overwrite a longer game | It reads before it writes |
| Sliding and growing would have fought over `transform`. Reduced motion stopped only one of them | Separate properties, and a rule for both |

**Not taken:** hiding games that other devices left open. They would stay open forever, and one line offers them.

## What the second reader found in the finished work

Fourteen points, tried out on a copy. All are fixed, each with a test where one was possible.

| Finding | What changed |
| --- | --- |
| After "New game", the answer of the server put another board in place of the new one | Only a board that the page opened with waits for a game to arrive |
| The sync sent an open game again and again while the player moved | Once in a run. Its end goes as well |
| A zoomed board shrank when the game ended | The zoom stays on the page |
| With a full storage, every second move was taken back | A copy that could not be saved is not looked for |
| "New game" in a tab that had slept replaced a game that another tab had finished | It looks at the saved game first, as a move does |
| The switch led back into a room that had been left | It remembers puzzles only |
| The arrow keys moved tiles while the switch or a sheet was open | Both keep the keys to themselves |
| Low and narrow windows were too wide | The layout for a phone on its side asks for a wide window |
| The zoom offered a step that did nothing when the buttons are shown | It counts them |
| A mouse let go outside the window moved tiles on its return | A move needs a pressed button |
| "No moves left" was read out twice | Once |
| The offer to go on with another game made the page scroll | The board leaves room for it |
| One rule stood twice in the styles | Gone |
| Nine places in the documents were out of date | Brought up to date |

## How it was checked

- **Rules and server:** unit tests, and tests against a real local database. The rule for two copies is compared in code and SQL for every pair.
- **Screens:** browser tests on GitHub at 360 and 1,280 px, ten window sizes, dark, light and high contrast, both color schemes, by key, mouse and button, offline, and with an account on two devices. Each screen has an accessibility check.
- **Cost for word players:** the first load grew by 4 KB (from 127 to 131 KB, compressed). No further request.

## Left open

- Not tried on a real phone, in Safari or Firefox, or with a screen reader.
- Processor time on Cloudflare itself.
