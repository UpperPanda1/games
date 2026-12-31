# Phase 3: a fuller puzzle screen, then more for rooms

The owner put the site online on December 31, 2026, played on it and found it too minimal. So this phase starts with the puzzle screen. The room features follow in part 2, as listed under "Phase 3 checklist" in [CLAUDE.md](../CLAUDE.md).

## Part 1: the puzzle screen

What the owner asked for:

1. A bigger keyboard, taller and closer to the board, and a bigger board.
2. Previous, next and random under the puzzle number.
3. A slower reveal of a guess.
4. A way back in the settings, to the screen you came from.
5. Solid tiles for letters in the wrong place, by default.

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
| Buttons above the board | 40 px high in windows up to 720 px, 44 px elsewhere | The new row has to come from somewhere. This way board and keys still grow on small phones |
| Large keyboard | Adds 8 px to a key, before 12 | The normal keys have grown by up to 20 px. With 12 more, the board would shrink on a laptop |
| Solid by default | The choice is saved under a new name, `near` | Browsers save every setting at once, so `tiles: outline` is stored for people who never chose it. They would not have seen the new default |

Live rooms use the same board and keyboard, so they get the same sizes and timing. No room rule changes.

### Steps, and how each is checked

- [x] Solid by default: unit tests for the default, an old saved outline, and a new choice of outline
- [x] Slower reveal: unit tests, and a browser test that reads the real animation
- [x] Back in the settings: unit tests with a real browser history, and a browser test from a puzzle
- [x] Previous, random, next: unit tests at both ends, with a finished archive and with the calendar's filter
- [x] Sizes: a browser test at nine window sizes. The whole game in view, no scrolling, bigger than before, board and keyboard close together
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

## Part 2: rooms

Not started. See "Start phase 3 here" in [HANDOFF.md](../HANDOFF.md).
