# Phase 3: a fuller puzzle screen, accounts with a password, then more for rooms

The owner put the site online on December 31, 2026, played on it and found it too minimal. So this phase starts with the puzzle screen. Part 2 replaces the ways to sign in. The room features follow in part 3, as listed under "Phase 3 checklist" in [CLAUDE.md](../CLAUDE.md).

## Part 1: the puzzle screen

What the owner asked for:

1. A bigger keyboard, taller and closer to the board, and a bigger board.
2. Previous, next and random under the puzzle number.
3. A slower reveal of a guess.
4. A way back in the settings, to the screen you came from.
5. Solid tiles for letters in the wrong place, by default.

And after seeing it:

6. A choice of color schemes in the settings, with green `#538d4e`, yellow `#b59f3b` and gray `#3a3a3c` as the default.
7. Smaller buttons for previous, random and next, no wider than the board, with a little space above. Board and keyboard stay as they are.

### Choices

| Need | Choice | Reason |
| --- | --- | --- |
| Size | Keys grow with the height of the window, from 54 to 72 px. The board takes what is left, up to 72 px a tile | One rule for phones, short laptops and large screens. Nothing scrolls |
| Room for the new buttons | Messages like "Not in the word list" lie over the gap between board and keyboard instead of keeping a line of their own | That line was the gap the owner saw. A message covers the edge of a few tiles and keys, but no letter, and taps go through it |
| Spare height | Goes above the board and below the keyboard, never between them | They stay together on tall windows |
| Previous and next | The day before and after, played or not. Greyed out at both ends of the archive | They walk through the calendar. "Next: #" after a game still leads to the next one you have not finished |
| Random | An unfinished puzzle, never the one on screen. The archive uses the same function | The button must always do something |
| Reveal | 400 ms a tile, 200 ms apart: 1.2 seconds in place of 0.6. Typing goes on meanwhile | Slow enough to follow each letter |
| Back in the settings | One step back in the browser's history. The archive, if the page was opened directly | It keeps the scroll position, the filter and the room |
| Buttons above the board | 32 px high in windows up to 720 px, 36 px elsewhere, as wide as the board together. The space above comes out of their row, and 5 px above and below also take a tap | Board and keys keep their size, and a finger still has 42 px |
| Color schemes | "Green and yellow" and "Blue and orange". The scheme colors everything that means solved or missed: tiles, keys, calendar, main button, statistics, the squares of a copied result and the text on the About page | One meaning, one color, on every screen |
| Letters on green and yellow | Dark, not white | White reaches 4.0 to 1 on this green and 2.6 on this yellow, too faint for the site's own rule of 4.5 |
| Colors in the light theme | The same three. Only text and lines in yellow are darker | The owner gave one set |
| Large keyboard | Adds 8 px to a key, before 12 | The normal keys have grown by up to 20 px. With 12 more, the board would shrink on a laptop |
| Solid by default | The choice is saved under a new name, `near` | Browsers save every setting at once, so `tiles: outline` is stored for people who never chose it. They would not have seen the new default |

Live rooms use the same board and keyboard, so they get the same sizes and timing. No room rule changes.

### Steps, and how each is checked

- [x] Solid by default: unit tests for the default, an old saved outline, and a new choice of outline
- [x] Slower reveal: unit tests, and a browser test that reads the real animation
- [x] Back in the settings: unit tests with a real browser history, and a browser test from a puzzle
- [x] Previous, random, next: unit tests at both ends, with a finished archive and with the calendar's filter
- [x] Sizes: a browser test at nine window sizes. The whole game in view, no scrolling, bigger than before, board and keyboard close together
- [x] Color schemes: unit tests for the default, the choice, the About page and a copied result. A browser test reads the three colors from the tiles, and checks both schemes in dark and light for contrast
- [x] Smaller buttons: the browser test for sizes also compares their edges with the board, and the space above
- [x] Look at the screens at 360 and 1280 px, dark and light
- [x] Review by a second reader, fixes, then the documents

### Sizes

Worked out from the styles, and checked by the browser test. In pixels, before and now:

| Window | Tile | Key height |
| --- | --- | --- |
| Small phone, 360 by 640 | 55, now 56 | 52, now 55 |
| Phone, 390 by 664 | 59, now 59 | 52, now 57 |
| Large phone, 412 by 839 | 60, now 72 | 52, now 72 |
| Laptop, 1280 by 650 | 57, now 58 | 52, now 54 |
| Laptop, 1536 by 730 | 60, now 68 | 52, now 58 |
| Desktop, 1280 by 800 | 60, now 65 | 52, now 64 |
| Large screen, 1920 by 950 | 60, now 72 | 52, now 72 |

On a desktop the keyboard is also wider, from 504 to 584 px. Between board and keyboard there were about 45 to 80 px, now 8 to 12.

### What the second reader found

No lost games and no broken rule of the game, but nine flaws. All are fixed, or written down as a choice.

| Problem | Fix |
| --- | --- |
| The result was taller than the keyboard it replaces, so a finished game scrolled | It is shorter now, and a browser test checks it at every size |
| In a room, "Connection lost" pushed Enter and Delete off a phone | The message lies over the title instead |
| A quick second guess swallowed the result of the first for screen readers, and its keys stayed gray | The first row is done at once, in solo games and in rooms |
| "Skip to content" broke the way back in the settings | It moves the focus without a new entry in the history |
| With the large keyboard, tiles got up to 3 px smaller on some laptops | The large keyboard adds 8 px in place of 12. At most half a pixel is left |
| Solid tiles make color the only difference between right and wrong place | The owner's choice. The outline stays in the settings |
| Buttons of 40 px are below the 44 px in the design | Written down as a choice, see above |
| Two browser tests proved less than they said | One now clicks a key under the message, the other says what it checks |
| Documents described the old look | Brought up to date |

### Left open

- Real phones, Safari, Firefox and a screen reader are not tested. The browser tests use Chromium.
- The live site does not have these changes until the owner releases them.

## Part 2: username and password

The owner wants people to sign in with a username and a password, and nothing else: no Google, no emailed codes. This needs no outside service, no domain and no key but `AUTH_SECRET`.

### Choices

| Need | Choice | Reason |
| --- | --- | --- |
| Slow hashing | The browser does it: PBKDF2 with SHA-256, 600,000 rounds, salted with the username. The server stores a salted HMAC of the result | The free plan gives 10 ms of processor time a request. Measured here, scrypt takes 43 ms and even 100,000 rounds of PBKDF2 take 18. The database alone lets nobody in, and each guess still costs a thief all 600,000 rounds |
| What the server sees | 43 letters made from the password, never the password | It cannot leak or be logged. The price: only the page can check that a password is long enough. Whoever goes around the page weakens only their own account |
| Usernames | 3 to 20 letters, numbers, `-` or `_`, the same in any case. They never change | They salt the password. Plain letters only, so that nobody can pose as someone else with a look-alike |
| Passwords | At least 8 characters, not the username and not one of the first that everyone tries. Typed twice | Nobody can reset a forgotten one |
| Forgotten passwords | Lost for good, and the page says so before the account is made | There is no email address to prove who is asking |
| Changing a password | On the account page, with the current one. Signs out every other device | The only answer when someone else has learned it |
| Making an account | Two rows in one batch, by this site's own SQL. The library only signs in | Its own way takes two steps, and a stop between them would leave a name that nobody can open |
| No migration | The username is stored in the `email` column as `ana@name.invalid`, an address that cannot exist | The library wants an address, and the column is already unique |
| Limits | Sign-in: 10 tries an hour for one name from one place, 60 an hour from one place, 100 an hour for one name. New accounts: 40 a day from one place, 1,000 a day in all. Saved games: 5,000 a day for one account. On top, 30 requests a minute from one place | Guessing gets nowhere, one home connection cannot lock a name, and one account cannot use up the rows that may be written in a day |
| What is said | The same words for a wrong password and an unknown name. That a name is taken has to be said when making an account | As little as possible |
| Removed | Google, emailed codes, Resend, the local mailbox | Not wanted, and what is not there cannot break |

### Steps, and how each is checked

- [x] Rules for names and passwords in `core`, with unit tests
- [x] Server: sign up, sign in, change the password, the limits. Tested against a real local database
- [x] Page: sign in, create an account, change the password. Component tests, and browser tests on two devices
- [x] A second reader tries to break in
- [x] The documents and the privacy page

### What the second reader found

No way into someone else's account, but twelve flaws. All are fixed, each with a test that failed first where one was possible.

| Problem | Fix |
| --- | --- |
| One account could use up the site's written rows of a day in four minutes, by sending the same games again and again | 5,000 saved games a day for one account |
| One home connection with IPv6 counted as 256 places, enough to lock a name or to use up the new accounts of a day | IPv6 counts by its first 56 bits |
| Strangers who guess at a name could keep its owner from changing the password | The limit for a name from anywhere holds for signing in only |
| Tries that were refused still counted against everyone behind the same address, until midnight | The narrow limit comes first, and the wide one lasts an hour |
| After making an account and signing out, the page offered to make another one | It asks to sign in |
| A sign-in with the old password could slip in while the password was changing | All other sessions end once more afterwards |
| The other form could be opened while a request was running | Not until the answer is there |
| The check of a new password looked at another text form than the key is made from | It looks at the same one |
| Changing the password or name after the session had ended led nowhere | The page asks to sign in again |
| The old password was taken as the new one | It says so |
| The privacy page left out one case of counting | Added |
| Leftovers of codes and Google | Removed |

### Left open

- A forgotten password. The owner could later get a button for it on `/admin`.
- Processor time on Cloudflare, and how long the hashing takes on an old phone. On this project's computer it takes a tenth of a second.

## Part 3: host controls, friends and leaderboards

Asked for by the owner on December 31, 2026. Friends were phase 4 of the plan and come now.

1. A room and everything in it is deleted once everyone has gone. No past rooms.
2. The host can remove a player and lock the room.
3. The site opens on the latest puzzle. The archive is one step away.
4. Friends: requests, a list, the rooms they are in, and leaderboards on several figures.
5. Screens that stay plain, with outlines and accents where they help to find things.

### How the server does it

**Friends are two wishes.** The table `friends` has one row for what one player wants with another: `yes` or `no`. Two people are friends when both rows say `yes`. Everything follows from that:

| Action | Change | What the other one sees |
| --- | --- | --- |
| Ask, or accept | My row says `yes`. Asking and accepting are the same write, so two people who ask each other at once are friends | A request, or a new friend |
| Decline | My row says `no` | Nothing. The request stays "waiting" for them, and asking again changes nothing until I let them |
| Take a request back | My row goes | The request is gone |
| Remove a friend | Both rows go, in one batch | I am gone from their list. They may ask again |

People find each other by username, or by a link that holds it. There is no search and no list of players. No answer holds an internal id, and someone who was only asked shows their username, never their name.

**Leaderboards are counted when someone looks.** `tallies` keeps the figures of one player together with the revision of the games they were counted from. Every write of a game raises that revision already, for the sync. So `GET /friends` counts again only for those whose revision has moved. Saving a game costs nothing more than before, and a corrected word or a merged game can never leave a wrong figure behind.

**Rooms tell the database who is in them,** in `rooms` and `room_players`, and only if someone there has an account. The room object writes when the picture for friends changes (someone comes or goes, the game starts or ends, the lock), not in every round. Asking the rooms themselves would wake each one up every time a friend looks. The rows go with the room.

**The account of a player in a room** comes from the session cookie of the connection, set by the Worker and never by the browser. It also holds the seat, so a player can go on with another device, and one account cannot sit in a room twice.

### Choices

| Need | Choice | Reason |
| --- | --- | --- |
| When a room goes | At once when the last one presses "Leave". One minute after the last connection dropped, three in the lobby | A reload or a tunnel also looks like leaving. In the lobby the host is often in another app, sending the link |
| Someone removed | Loses seat and points, and cannot return with the same browser or account | A new browser gets around it, so the lock is there |
| Lock | Keeps new people out, never someone with a seat | A dropped connection must not cost the game |
| Rooms won | Two numbers for each account. A game counts if at least two accounts played to its end | Counts without keeping any room. One person with two tabs cannot win against themselves |
| Points this week | 6 for one guess down to 1 for six, for the first 10 finished puzzles of a day, by the server's clock in UTC. Added old games earn none | As planned. It does not reward hours online |
| Average and share solved | From 10 finished puzzles on | One lucky game should not lead. The plan had 30, which leaves a new circle of friends without a board |
| Seen by friends | Name, figures, results by puzzle, and the current room, which a switch hides | Said on the privacy page |
| How many | 200 friends and open requests, 100 tries to add someone a day | Keeps lists short and guessing at usernames slow |
| Open requests | The number comes with the sync that runs when the site opens | No request of its own on every visit |

### Steps

- [x] Rooms: remove, lock, seat by account, close early
- [x] The latest puzzle first, and a menu during a game on phones
- [x] Server: friends, tallies, rooms of friends
- [x] Screens: friends, one friend (gone since [phase 5](phase-5.md), where one table compares everyone), leaderboards, friends on a puzzle
- [x] Outlines and accents
- [x] A second reader checks this part, then the whole code and its speed

### What the review found

One reader attacked this part, another read all of the code and measured it. Neither found anything critical. 3,000 random rooms and 360 random players held against a separate count.

| Finding | What changed |
| --- | --- |
| Every sync read all games of the player: 2,006 rows with 2,000 games | The query uses the index on `rev` now: 6 rows |
| Counting a player again read about 14 rows for each game | 2 rows for each game, by leaving window functions out. At most 20 players at a time, and long records wait some minutes between two counts |
| The winner lost the win if the loser left during the last reveal | The game counts when the last round ends, not ten seconds later |
| A lobby whose phones all vanished stayed for good | An open room looks every five minutes who is still connected, also after a restart |
| The first page stayed empty on a slow connection | After 1.5 seconds it opens the newest puzzle on the device. Requests give up after 20 seconds |
| Someone who only plays never saw "A new version is ready" | It shows under a finished puzzle too |
| "Decline" was final, and said so only in a hint that phones do not show | The page says it, lists whom you turned down, and "Let them ask" takes it back |
| A failed write at the end left a dead room on the friends page for hours | A second try after a second |
| A game received just after Monday 0:00 UTC could be missing from the new week | Figures of another week count as out of date |
| Smaller ones | Success is rounded the same way everywhere. An ended friendship leaves the screen. A friend link shows nothing but a username. Deleting an account takes its counters along. The focus moves to a line that says what happened |

### Left open

- **The first signed-in request on a fresh server takes 19 to 38 ms of processor time** in Node, over the 10 ms of the free plan. Cloudflare forgives single requests, but by how much is not known. Watch for error 1102 after the release.
- **Whoever stands in for a host can remove the first host for good,** once that one has been gone for 30 seconds.
- **Correcting a word reads every stored result.** That is fine up to a few hundred thousand games. An index on `(pack, no)` would end it, for one more write per game.
- **Any well-formed room code wakes a room object,** and joining has no limit of its own.
- **Free plan:** with these changes about 3,000 signed-in players a day by the second reader's estimate. Live rooms run out first, at roughly 100 long games a day.
