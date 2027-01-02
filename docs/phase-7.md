# Phase 7: rooms for 2048

Started January 2, 2027. The launch moves to phase 8.

Friends play 2048 against each other, live or over days. Word rooms keep their rules and their screens.

## Ways to play

Each player has a number of their own that the tiles follow from. The same tiles for all was the first idea, but a watcher in a second window could then copy the leader move by move. It would not have been fairer either: where a tile lands depends on the empty cells, so two boards part after a few moves.

| Mode | Ends | Who wins the round | Settings |
| --- | --- | --- | --- |
| **Race** | When someone makes the tile. Otherwise when all boards are stuck | Whoever makes it first. If nobody does: highest tile, then score | Tile 128, 256, 512, 1024, **2048**, 4096, 8192. Rounds **1**, 3, 5 |
| **Best score in time** | When the time is up, or all are stuck | Highest score | 1, 2, **3**, 5 or 10 minutes, or any other number up to 60. Rounds **1**, 3, 5 |
| **Same number of moves** (new) | When all have made them, or are stuck | Highest score | 100, **200**, 300 or 500 moves. Rounds **1**, 3, 5 |
| **Long game** | When the **first** player is stuck, or when **everyone** is | Highest score, whoever was stuck first | Which of the two. Always one round |

**Why "Same number of moves" was added:** without a clock it is pure thinking, a slow player has no disadvantage, and everyone can play when it suits them. It costs one line of rules.

**Looked at and left out:** knockout (the lowest score is out every minute) leaves players with nothing to do and needs four or more. Attacks with extra tiles would make one board depend on another, so no browser could play ahead of the server. Fewest moves to a tile is the race for patient people, and "Same number of moves" covers it.

**Long game, the two endings.** "First player stuck" is the owner's rule. It rewards the one who leads at that moment, so it can pay to fill your own board while ahead, and a friend who is away loses the rest of their game. "Everyone stuck" lets each play to the end, at any time of day. The first is the default, and the form says what each means.

**Several rounds:** most rounds won, then the sum of all scores. Equal in both shares the place. A round without any points has no winner. Whoever did not play the last round to its end ranks below everyone who did.

## People

- Up to 8 play and up to 16 are in the room. Whoever comes when 8 play, watches.
- **Joining during a game:** anyone with the link or code, and friends from their list, can come in at any time unless the room is locked. They watch, and play from the next round or the next game.
- **Only watching** is a choice in the list of players, for as long as wanted. It counts from the next round on.
- **Everyone sees everyone's board live,** as a small one with name and score. Watchers, and players whose own board is done, also have one of them large. They choose which. It begins with the leader, and the small ones keep their places.
- Eight places: whoever came first plays. Someone who wants to play when eight do is told that it is full.
- The host starts, locks, removes people and goes on to the next round. The role passes on after 30 seconds without a connection, and the first host gets it back, as in word rooms.

## How long a room stays

| Room | Stays after the last person has gone |
| --- | --- |
| Lobby | 3 minutes, as now |
| Timed game | 1 minute, as now |
| Race, moves or long game that is not decided | **7 days** after the last visit |
| Their results | 1 day, so that whoever was away can see them, unless a new game begins |
| Everyone has left for good | Gone at once |

- **Coming back:** the same link, or the list "Your open games" on the page Rooms. With an account the list comes from the server and works on every device. A guest's list is kept in the browser, and the seat hangs on that browser's token.
- **Leaving** with an open board asks first. In a game without a clock: *Come back later* only closes the page, *Give up* ends the own board. Closing the tab is always the first.
- **Giving up** keeps the score but never wins, and never ends a long game for the others. When only one player has not given up, the round is over and theirs.
- **While someone is away** nothing happens to their board. The others play on.
- **Waiting for someone who does not come back:** once no open board has moved for a while, the host can end the round as it stands. That counts from the last move, so a forgotten tab holds nobody up. It is 10 minutes in a race or a game of moves, and 24 hours in a long game. A stand-in for the first host always waits 24 hours.
- In an undecided game only the first host can remove someone with a board, so a stand-in cannot win that way. Time games are free of this. If the first host is gone for good, whoever is in charge then takes the role over.
- **The next round** of a game without a clock starts 10 seconds after the last one, if two players are connected. Otherwise it waits for them, or the first host ends the game. A stand-in can do that after 24 hours.
- Watchers who have been gone for 3 minutes lose their place. Players keep it until the game is over.

## How moves travel

1. The browser plays at once, without waiting. It knows the number of the round, so its tiles are those of the server.
2. It sends its moves in lots: every 2 seconds in races and time games, every 5 in the others, every 10 while nobody else is there. At once when the board is done, the time is up or the page is hidden. Only one lot is on its way at a time, with up to 500 moves.
3. A lot says where it begins, by the number of moves and the score: `{ type: 'moves', round, from, score, moves }`. If that is not where the room's copy stands, the room answers with its copy and takes nothing.
4. The room keeps the 16 cells, the score and the number of moves for each board. Not the moves, so a lot of any game costs the same to check.
5. With each answer the browser plays its own waiting moves up to the number that the room has, and compares the board. If both agree, the rest goes out. If not, another device went on, and the waiting moves are dropped.
6. Without a connection one can play on. What waits is also kept in the browser's storage, so a closed tab does not lose it.
7. **The end of a round** that the score decides has 2.5 seconds for lots that are still on their way: when the time is up, when a long game is decided, and when the host ends a round. Boards stand still from then on.
8. **Race:** the room's clock decides who was first, and the round ends at that moment.
9. Watchers get the last lot with each board, and where it began, and play it back with the usual animation.

The server believes no score, no tile and no time from a browser. A solver cannot be told from a person, as in the solo game.

**Cost.** Each lot is one row written and one message, of which twenty count as one request. The free plan has 100,000 rows and 13,000 GB-seconds a day, for both games together.

| Four people | Rows | GB-seconds | Such games a day |
| --- | --- | --- | --- |
| Time game or race, 5 minutes | 600 | 38 | 160 by rows |
| Long game, 1 hour without a break | 2,900 | 460 | 28 by duration |

Writing each move alone would allow about 20 of the first kind. A room that waits for its players sleeps and costs nothing but a few KB.

## Structure

**One more class, one shared shell.** `Room2048` is a second Durable Object class beside `Room`. What both need moves into `live-room.ts`: sockets, hello, flood guard, silent phones, alarm, save, telling the database. Each class adds its rules and its messages. Word rooms and their stored state stay as they are. A release adds the class through the tag `v2` in `wrangler.jsonc`, without a step for the owner.

**The code says which game.** Codes of 2048 have seven letters, those of word rooms six. So one field takes every code, one address opens every socket, and a link or a friend's room leads to the right game without asking the server. No word room that is open during the release is touched.

**Rules** (`packages/core`)

- `room-people.ts`: seats, host, lock, removal, names, taken out of `room.ts` for both games.
- `2048/rules.ts`: `play2048(id, board, moves)` goes on from cells, score and number of moves.
- `2048/room.ts`: config, state, `step`, `nextAlarm`, `presence`, `openGame2048` (who can come back to it).
- `2048/room-view.ts`: `viewFor2048`, the only place that decides what someone sees. The number behind a board goes to its player and to watchers, who need it for the animation. Numbers of later rounds never leave the server.

**Server** (`apps/api`)

- `POST /api/rooms/2048` makes a room. `GET /api/rooms/:code/socket` opens either kind.
- `GET /api/friends` also returns the kind of each friend's room, and `open`: the player's open games.
- Migration `0007_rooms_2048.sql`: `open_2048` (user, code, config, players, decided, until) and `players_2048` (rooms played and won).
- The night job removes what has expired. Before an account is deleted, its open rooms are told to forget the name.
- Leaderboard of 2048: one more column, "Room wins". A game counts with two accounts that played it to the end, as with words. Scores in rooms do not count as solo games.

**Screens** (`apps/web`)

- `/2048/rooms` and `/2048/r/:code`, and "Rooms" in the bar and the menu of 2048.
- Shared with words: connection, name form, endings, list of players, invitation, clock. They take what differs as properties.
- `use-room-board.ts` holds the own board: confirmed copy, waiting moves, sending, settling.
- `use-playback.ts` plays a watched board.

```
Phone, playing            Phone, watching           Desktop
┌────────────────────┐    ┌────────────────────┐    ┌──────────────────────────────────┐
│ Room  Players Leave│    │ Room  Players Leave│    │ Room   − 100% +    Players  Leave│
│ Score    First to  │    │ First to 2048      │    │ ┌────────────┐  First to 2048    │
│ 2,368    2048      │    │ [Ana] [Ben] [Cleo] │    │ │            │  Score 2,368      │
│ ▦ Ben  ▦ Cleo  ▦ … │    │ ┌────────────────┐ │    │ │   board    │  ▦ Ben  1,940     │
│ ┌────────────────┐ │    │ │  Ana's board   │ │    │ │            │  ▦ Cleo 1,204     │
│ │     board      │ │    │ └────────────────┘ │    │ └────────────┘  ▦ …              │
│ └────────────────┘ │    │ You play from the  │    │ one line of text                 │
│ one line of text   │    │ next round         │    └──────────────────────────────────┘
└────────────────────┘    └────────────────────┘
```

- **Room for it at 360 × 640:** the bars of the site are hidden, as in word rooms. Title 56, scores 48, the others 64, line 32, gaps 24 leave 416 px for a board of 328. Up to seven others stand in one row that scrolls sideways, outside the area for swipes.
- **A phone on its side** has the board on the left and everything else on the right, like the desktop.
- **Keys:** arrows and W, A, S, D move only while the own board is open. The boards to watch are buttons. Dialogs keep their keys.
- **Screen reader:** the own moves are read out as in the solo game. Of the others only what counts: who is done, a new leader, and the end of a round.

**Flow:** Rooms → lobby (code, link, players, settings) → 3, 2, 1 → round → standings with all boards, 10 seconds → next round → results → "Play again".

## What the second reader of this plan changed

Twenty findings. The ones that changed a rule:

| Finding | Change |
| --- | --- |
| A forgotten tab would have blocked a round forever | Waiting goes by the last move, not by the connection |
| The button to end a round would never have appeared, since only the clock had moved | The view says from when it is allowed |
| "Give up" could win a long game | It never wins, and ends nothing for others |
| Two devices could have mixed two histories of one board | Lots carry the score, and the browser compares before it sends the rest |
| A long game could have ended on a score 2 seconds old | 2.5 seconds for what is on its way |
| A stand-in host could have ended a game of days after a minute | 24 hours |
| A watcher could have copied the leader | Everyone has their own tiles |
| Codes with a digit first would have cut off word rooms during the release | Seven letters instead |
| One hour of a long game would have cost 7% of the day's rows | Fewer lots when nobody needs them |
| Moves made offline would have been lost with the tab | Kept in storage |
| A loser could have left to keep a win from counting | Everyone who made a move has played |

## Steps

Each leaves the site working, tests first.

- [x] 1. `room-people.ts` out of `room.ts`. The old tests stay as they are
- [x] 2. Rules of 2048 rooms: modes, ends, ranking, joining, watching, waiting, ending for the absent, lots that come twice, late, out of order or impossible
- [x] 3. View: what a player, a finished player and a watcher get, and that no later number leaves
- [x] 4. Shared shell, second class, code by game, routes. Tests: full games, restart in the middle, a room that sleeps and comes back, devices, floods
- [x] 5. Database: open games, wins, clean-up, deletion, export
- [x] 6. Shared room screens, then Rooms, lobby, game, watching, results
- [x] 7. Browser tests and pictures at 360 and 1,280 px: two players and a watcher, connection lost, reload, coming back
- [x] 8. About, privacy, all documents
- [x] 9. A second reader attacks the finished work

## What the second reader found in the finished work

Twenty points, tried out on a copy. All are fixed, those in the rules and the protocol with a test each.

| Finding | What changed |
| --- | --- |
| A newcomer became first host once the real one had been gone for three minutes | The host of the moment takes the role over |
| A stand-in could remove a leader whose board was done, and win | Nobody with a board can be removed by a stand-in before the results |
| Opening a second game wiped the unsent moves of the first | Each board has its own entry in the browser |
| "Leave" after the own board was done dropped the game without a question | It asks, and "Come back later" comes first |
| A second tab, or a new version, took a guest's game off the list | Only the end of the game does |
| "Come back later" left the last moves in the browser | They go out on the way |
| The pause between rounds said one thing and did another when a line blinked | One rule for both |
| A vanished phone was noticed only at the end of a round, up to an hour later | A look every 5 minutes |
| The name of a deleted account stayed in rooms that it had left | Those rooms are told as well |
| Someone who had left still took one of eight places, and someone who came back could be a ninth | Places are counted in one way everywhere, and the page gets the answer from the room |
| "Ana wins" after she had given up the last round | Those who stayed rank first |
| A stand-in could end a game of five rounds after 30 seconds | 24 hours, and a question first |
| No link to copy once a game had begun | In the list of players |
| The list of boards moved under the finger | By seat |
| Five texts were not true in every case | Corrected |
| One unreadable row would have taken the page Friends down | It is skipped |

The browser tests found one more: hidden text in the row of small boards made the page wider than the window.

## How it was checked

- **Rules:** a room on a clock that the test moves, with every mode, each way to end, absence of days, and two readers' cases.
- **Server:** against a real local Durable Object and database: restarts, a sleeping room, devices, floods, deletion.
- **Screens:** the real rules behind the real page, without a network. Browser tests on GitHub at 360 and 1,280 px with two players and a watcher, with eight players on nine window sizes, a lost connection and a reload. Each screen has an accessibility check.

## Left open

- Not tried on real phones, in Safari or Firefox, or with a screen reader.
- Nobody is told when a friend has moved on in a long game.
- Joining a word room in the middle of a game stays as it was: watching until the next round.
