# Screens and design

The archive calendar is the home page, and a game fills the screen with nothing but the board and keyboard. There is no marketing page: a first-time visitor sees the calendar and one line that explains it.

## Site map

| Address              | Screen                                        | Who can see it                                          |
| -------------------- | --------------------------------------------- | ------------------------------------------------------- |
| `/`                  | Archive calendar                              | Everyone                                                |
| `/play/past/1062`    | One puzzle, by pack and number                | Everyone                                                |
| `/rooms`             | Create or join a room, recent rooms           | Everyone                                                |
| `/r/K7MPQ2`          | Lobby, rounds and results of one room         | Anyone with the link                                    |
| `/stats`             | Track record and analytics                    | You (guests see this device's games)                    |
| `/friends`           | Friends, invites, boards                      | Signed in. Guests see what it does and a sign-in button |
| `/friends/:id`       | Side-by-side comparison                       | Accepted friends                                        |
| `/settings`          | Display, play, account, data                  | Everyone                                                |
| `/about`, `/privacy` | Sources, unofficial status, contact, policies | Everyone                                                |

Four items carry all navigation: Archive, Rooms, Stats, Friends. They sit in a top bar on desktop and a bottom bar on phones. An account button stays at the top right of every screen outside a game, and leads to sign-in and settings. The phone bar hides during play so the keyboard gets the room.

## Archive

![Desktop archive, one year at a glance, sample data](images/archive-desktop.png)

- A day's color shows its state. The number of guesses appears on hover, on long press, and to screen readers.
- The jump box takes a puzzle number (`1062`), a date (`2024-05-16`, `16 May 2024`) or `yesterday`. If `05/06/2023` could mean two dates, it offers both.
- The archive never lists answers. Finished days show your own result only.
- The page opens on the year you last used. The selected year, filter and scroll position survive going back from a game.
- Arrow keys move by day, Page Up and Page Down by month, Enter opens. Slash focuses the jump box.

## Phone screens

![Phone screens for the archive, a solo game and a room, sample data](images/phone-screens.png)

- **Archive:** one month at a time. Tapping the month name opens a sheet with every year and month plus overall progress, so any date is three taps away. An unfinished game shows as "Continue" in place of the blue button's text.
- **Game:** the arrow returns to the calendar at the same place. The three dots hold hard mode, settings and "report a problem".
- **Room:** friends shrink to a strip above your board. With more than three opponents the strip scrolls sideways.

## Live room on desktop

![Live room on desktop, sample data](images/room-desktop.png)

The keyboard sits below the board and is left out of this drawing. Other players show as guesses used, and their colors appear once you finish. Points update when a round ends, so the list does not jump while people think.

## Main flows

1. **First visit:** the calendar opens with recent months unplayed. Pick a day, play, see the result under the board, then "Next unplayed". No sign-up prompt appears until three games are finished, and then only as one line under the result.
2. **Find a date:** type it in the jump box, or tap the month, year and day.
3. **Join a room:** open the link, type a name, wait in the lobby, play. No account.
4. **Create a room:** Rooms, then "New room". Defaults are already set, so the next tap is "Copy link".
5. **Sign up:** Google or an emailed code, choose a display name, then answer "Add 37 games from this device?"
6. **Compare:** share an invite link. When the friend accepts, the comparison opens straight away.

## Layout of the other screens

| Screen       | Desktop                                                                                 | Phone                                                                                     |
| ------------ | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Game result  | Under the board: your guesses, site average, friends' results, "Next unplayed", "Share" | Same, in place of the keyboard                                                            |
| Room lobby   | Settings on the left, players and link on the right, "Start" at the bottom              | Link first, then players, then settings in one collapsed row                              |
| Room reveal  | The answer, everyone's full boards side by side, points gained                          | The answer, then boards stacked, yours first                                              |
| Room results | Final table, then a grid of rounds by players                                           | Final table, then one row per round that expands                                          |
| Stats        | Four figures across the top, guess spread and trend below, then opening words           | Same order in one column                                                                  |
| Friends      | Weekly board on the left, friend list on the right                                      | Board first, list below. Tabs switch between week, average and rooms                      |
| Comparison   | Two columns under one shared scale, biggest gaps below                                  | Paired bars in one column. With nothing shared yet, it suggests a puzzle for both to play |
| Settings     | One 560 px column of plain rows                                                         | Same, full width                                                                          |

Every screen also needs its empty, loading, offline and error state. For example: "No friends yet. Copy your invite link."

## Color

Dark is the default. Settings offers dark, light and match device. Text reaches at least 4.5 to 1 on `bg`, `surface` and `raised` in both themes. Do not put blue or orange text on `absent`.

| Token       | Dark    | Light   | Use                                              |
| ----------- | ------- | ------- | ------------------------------------------------ |
| `bg`        | #0F1113 | #FAFAF8 | Page                                             |
| `surface`   | #171A1D | #FFFFFF | Panels, sheets                                   |
| `raised`    | #1F2327 | #F1F1EE | Unplayed days, hover                             |
| `line`      | #2B3036 | #DCDDD9 | Dividers                                         |
| `control`   | #69727D | #7D838A | Borders of inputs and buttons (3 to 1 or better) |
| `text`      | #ECEEF0 | #15181B | Main text (16.3 to 1 on dark)                    |
| `muted`     | #A3ABB5 | #565D66 | Secondary text (8.2 to 1 on dark)                |
| `right`     | #5AA9F0 | #1767B0 | Right place, main button, solved                 |
| `on-right`  | #0F1113 | #FFFFFF | Letters and words on `right`                     |
| `near`      | #F0A24A | #8F4C00 | Wrong place, missed                              |
| `absent`    | #2A2F35 | #D9DBDD | Letter not in the word                           |
| `on-absent` | #AEB6BF | #454B53 | Letters on `absent`                              |
| `danger`    | #F07A72 | #B3261E | Delete, errors                                   |

**Tile states use shape as well as color.** In grayscale the blue and orange look almost the same (1.2 to 1), so color alone is not enough:

| State           | Look                          | Spoken as        |
| --------------- | ----------------------------- | ---------------- |
| Right place     | Solid blue, `on-right` letter | "A, right place" |
| Wrong place     | Orange outline, orange letter | "C, wrong place" |
| Not in the word | Dim gray fill, gray letter    | "S, not in word" |
| Typed, not sent | Gray outline, main text color | "R"              |
| Empty           | Faint outline                 | "empty"          |

The calendar uses the same shapes: solid blue for solved, orange outline for missed, a blue corner for in progress, gray outline for played in a room, and plain for unplayed.

## Type, spacing and motion

- **Typeface:** Atkinson Hyperlegible Next, made to keep similar letters apart, which suits a letter game. It is free under the [Open Font License](https://fontsource.org/fonts/atkinson-hyperlegible-next/about) with weights from 200 to 800. Host the file yourself. Use its Mono version for clocks and tables.
- **Sizes:** 12, 14, 16 (body), 20 and 28 px. Weights 400, 600 and 700 only.
- **Spacing:** 4, 8, 12, 16, 24, 32 and 48 px. Corners are 4 px on tiles and keys, 6 on buttons, 8 on panels.
- **Tiles:** 60 px on desktop. On phones, the smaller of 58 px and what fits the visible height, down to 36 px. Below that, in landscape or with enlarged text, the page scrolls instead of shrinking further.
- **Touch size:** buttons 44 px high. Letter keys are 30 by 52 px at a 360 px width, with 4 px gaps.
- **Widths:** the archive stops at 1,120 px and the game at 520 px. Layout changes at 640 and 1,024 px.
- **Motion:** a tile takes 220 ms to show its result, each one 90 ms after the last. Sheets take 160 ms. A rejected word shakes once, by 4 px. Nothing else moves. With reduced motion on, results appear at once.

## Keeping it plain

- No gradients, glow, blurred glass, floating shapes, sparkles, mascots, emoji in the interface, or confetti.
- Separate things with space and one thin line. Avoid cards inside cards and pill-shaped labels.
- One filled button per screen. Everything else is an outline or a text link.
- Icons only where a word will not fit, always with a label for screen readers.
- Write like a person: "Not in the word list", "Solved in 4", "Room is full". No exclamation marks.
- Put real states in the design from the first day: 0 games, 2,021 games, a 20-letter name, a lost connection.

## Accessibility

- Everything works by keyboard with a visible 2 px focus ring.
- The board is announced row by row after each guess, for example "Guess 2: B not in word, R right place, A right place, C wrong place, E right place".
- Board and calendar have proper grid labels. Finished, missed and unplayed days are spoken, not just colored.
- Text can grow to 200% without losing controls.
- Room deadlines are the one hard time limit. The host can choose 5 minutes, and solo play has no limit at all.
- Settings include solid-fill tiles, a high-contrast set, a larger keyboard, and reduced motion.
