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
| Size | Keys grow with the height of the window, from 54 to 72 px. The board takes what is left, up to 72 px a tile | One rule for phones, short laptops and large screens. Nothing scrolls, and nothing gets smaller than before |
| Room for the new buttons | Messages like "Not in the word list" lie over the gap between board and keyboard instead of keeping a line of their own | That line was the gap the owner saw. The message covers no letter and no key takes less room |
| Spare height | Goes above the board and below the keyboard, never between them | They stay together on tall windows |
| Previous and next | The day before and after, played or not. Greyed out at both ends of the archive | They walk through the calendar. "Next: #" after a game still leads to the next one you have not finished |
| Random | An unfinished puzzle, never the one on screen. The archive uses the same function | The button must always do something |
| Reveal | 400 ms a tile, 200 ms apart: 1.2 seconds in place of 0.6. Typing goes on meanwhile | Slow enough to follow each letter |
| Back in the settings | One step back in the browser's history. The archive, if the page was opened directly | It keeps the scroll position, the filter and the room |
| Solid by default | The choice is saved under a new name, `near` | Browsers save every setting at once, so `tiles: outline` is stored for people who never chose it. They would not have seen the new default |

Live rooms use the same board and keyboard, so they get the same sizes and timing. No room rule changes.

### Steps, and how each is checked

- [ ] Solid by default: unit tests for the default, an old saved outline, and a new choice of outline
- [ ] Slower reveal: unit tests, and a browser test that reads the real animation
- [ ] Back in the settings: unit tests with a real browser history, and a browser test from a puzzle
- [ ] Previous, random, next: unit tests at both ends, with a finished archive and with the calendar's filter
- [ ] Sizes: a browser test at eight window sizes. The whole game in view, no scrolling, bigger than before, board and keyboard close together
- [ ] Look at the screens at 360 and 1280 px, dark and light
- [ ] Review by a second reader, fixes, then the documents

## Part 2: rooms

Not started. See "Start phase 3 here" in [HANDOFF.md](../HANDOFF.md).
