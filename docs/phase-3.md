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

## Part 3: rooms

Not started. See "Start phase 3 here" in [HANDOFF.md](../HANDOFF.md).
