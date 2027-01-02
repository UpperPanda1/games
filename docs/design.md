# Screens and design

The drawings here came before the build. Pictures of the real screens are on the `screens` branch, renewed by every push.

The site opens on a landing page with one big icon for each game, by the owner's choice of January 2, 2027. The word game opens on the latest puzzle, and the archive is one step away. A game fills the screen with nothing but the board and keyboard. There is no marketing page.

## Site map

| Address | Screen | Who can see it |
| --- | --- | --- |
| `/` | Landing page: choose a game | Everyone |
| `/words` | Leads to the latest puzzle | Everyone |
| `/words/archive` | Archive calendar | Everyone |
| `/words/play/past/1062` | One puzzle, by pack and number | Everyone |
| `/words/rooms` | Create or join a room, rooms of friends | Everyone |
| `/words/r/K7MPQ2` | Lobby, rounds and results of one room | Anyone with the link |
| `/words/stats` | Track record and analytics | You (guests see this device's games) |
| `/words/friends`, `/words/friends?add=ana_b` | Rooms, leaderboard, list of friends, requests. The second one offers to add that player | Signed in. Guests see what it does and a sign-in button |
| `/words/settings` | Display and play, for this browser | Everyone |
| `/words/account` | Sign-in, or the account: saved or not, old games, name, sign-out, download, deletion | Everyone |
| `/words/about`, `/words/privacy` | Sources, unofficial status, contact, policies | Everyone |
| `/2048` | The game 2048 | Everyone |
| `/2048/rooms` | Open games, rooms of friends, join or create a room | Everyone |
| `/2048/r/K7MPQ2Z` | Lobby, rounds, watching and results of one room | Anyone with the link |
| `/2048/stats`, `/friends`, `/settings`, `/account`, `/about`, `/privacy` | The same pages inside 2048 | As above |

Addresses without `/words` from before January 2, 2027 lead to the same pages. The name of the game at the top left opens a list of both games, with "All games" below them, which leads to the landing page. Switching stays on the same kind of page, or leads to the game that was open last. Five items carry the navigation of the word archive: Play, Archive, Rooms, Friends and Stats. 2048 has four: Play, Rooms, Friends and Stats. They sit in a top bar on desktop and a bottom bar on phones. Settings and the account stay at the top right. The number of open friend requests stands next to Friends. On phones both bars hide during play, so the keyboard gets the room, and a menu at the top left of the puzzle leads everywhere, with both games at its top. 2048 keeps the bars, except in a room and on a phone that lies on its side.

## Landing page

- "Choose a game", then two squares with the names below them. Under each other on a phone, side by side where the window is wider than high. Up to 320 px, or what the window leaves. Nothing scrolls.
- Each icon is four tiles: W O R D in the colors that a guess would have, and 2 0 4 8 in the colors of those tiles. They are drawn from the color tokens, so they follow the theme, the color scheme and the contrast.
- The square and its name are one link. No bars, no account, no scores, only "About this site" and "Privacy" at the bottom.

## Archive

![Desktop archive, one year at a glance, sample data](images/archive-desktop.png)

- A day's color shows its state. The number of guesses appears on hover, on long press, and to screen readers.
- The jump box takes a puzzle number (`1062`), a date (`2024-05-16`, `16 May 2024`) or `yesterday`. If `05/06/2023` could mean two dates, it offers both.
- The key below the calendar is also the filter: Solved, Not solved, In progress, Not played. Days left out step back but can still be opened.
- The archive never lists answers. Finished days show your own result only.
- The page opens on the year you last used. The selected year, filter and scroll position survive going back from a game.
- Arrow keys move by day, Page Up and Page Down by month, Enter opens. Slash focuses the jump box.

## Phone screens

![Phone screens for the archive, a solo game and a room, sample data](images/phone-screens.png)

- **Archive:** one month at a time, whole on a 360 by 640 px screen. The years stay in a row above it and the month name opens the phone's own list, so any date is three taps away. The jump box sits below the calendar. An unfinished game shows as "Continue" in place of the main button's text.
- **Game:** "Archive" returns to the calendar at the same place, and the menu beside it opens the rest of the site. Hard mode is a button at the top right that locks with the first guess. Previous, Random and Next sit under the puzzle number. Previous and Next lead to the day before and after, played or not. Random opens an unfinished puzzle.
- **Room:** friends shrink to a strip above your board. With more than three opponents the strip scrolls sideways.

## Live room on desktop

![Live room on desktop, sample data](images/room-desktop.png)

The keyboard sits below the board and is left out of this drawing. The clock and the other players share a column on the right. Other players show as guesses used, and their colors appear once you finish. Points update when a round ends, so the list does not jump while people think.

## Main flows

1. **First visit:** pick a game. In the word game the latest puzzle opens. Play, see the result under the board, then the next one. No sign-up prompt appears until three games are finished, and then only as one line under the result.
2. **Find a date:** type it in the jump box, or tap the month, year and day.
3. **Join a room:** open the link, type a name, wait in the lobby, play. No account.
4. **Create a room:** Rooms, then "New room". Defaults are already set, so the next tap is "Copy link".
5. **Sign up:** a username and a password, typed twice, then answer "Add 37 games from this device?"
6. **Become friends:** type a username, or send your own link. After a yes, each one is on the other's board. A no is not told, and can be taken back.
7. **Meet:** a friend's room shows on Friends and Rooms with "Join".

## Layout of the other screens

| Screen | Desktop | Phone |
| --- | --- | --- |
| Game result | Under the board: the result, "Copy result", the next unplayed puzzle, words left after each guess, friends' results | Same, in place of the keyboard |
| Room lobby | One column: code and link, players with the host's controls, settings, "Start" | Same |
| Room of 2048 | The board on the left. Beside it what the round is about, the own score, and everyone else's board, small | Score and aim, one row of small boards that scrolls sideways, then the own board |
| Watching 2048 | The same, with one board large. The small ones are buttons that choose it. They keep their places while the round runs | Same |
| Room reveal | The answer, everyone's full boards side by side, points gained | The answer, then boards stacked, yours first |
| Room results | Final table, then a grid of rounds by players | Final table, then one row per round that expands |
| Stats | Six figures, guess spread, average over time, first words, repeated letters, a table by year, latest games. The middle three show once there are enough games | Same order in one column |
| Friends | Requests and live rooms on top, then the leaderboard over the full width, then the list of friends beside adding someone. A press on a heading of the board ranks by that figure, and each figure keeps its own best first | The same order in one column. The board moves sideways, with places and names standing still |
| 2048 | Score, best and "New game" in one row, one line of text with the zoom, then the board. No part moves when a game ends | The same over the full width. On its side, the scores stand beside the board |
| Settings | One 560 px column of plain rows. "Back" leads to the screen before | Same, full width |

Every screen also needs its empty, loading, offline and error state. For example: "No friends yet. Add someone by username, or send them your link."

## Color

Dark is the default. Settings offers dark, light and match device. Text reaches at least 4.5 to 1 on `bg`, `surface` and `raised` in both themes. Do not put text in `right` or `near` on `absent`.

The settings offer two color schemes. `right`, `near` and `absent` belong to the scheme, everything else is shared.

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `bg` | #0F1113 | #FAFAF8 | Page |
| `surface` | #171A1D | #FFFFFF | Panels, sheets |
| `raised` | #1F2327 | #F1F1EE | Unplayed days, hover |
| `line` | #2B3036 | #DCDDD9 | Dividers |
| `control` | #69727D | #7D838A | Borders of inputs and buttons (3 to 1 or better) |
| `text` | #ECEEF0 | #15181B | Main text (16.3 to 1 on dark) |
| `muted` | #A3ABB5 | #565D66 | Secondary text (8.2 to 1 on dark) |
| `right` | #538D4E | #538D4E | Right place, main button, solved |
| `on-right` | #0F1113 | #0F1113 | Letters and words on `right` (4.8 to 1). White would reach only 4.0, and 2.6 on the yellow |
| `near-fill` | #B59F3B | #B59F3B | A tile in the wrong place, with dark letters |
| `near` | #B59F3B | #75661C | Missed days and outlines. As text on a light page, the yellow of the tiles would be too faint |
| `absent` | #3A3A3C | #3A3A3C | Letter not in the word |
| `on-absent` | #C8CDD3 | #C8CDD3 | Letters on `absent` |
| `danger` | #F07A72 | #B3261E | Delete, errors |

The other scheme, for `data-palette="blue"`:

| Token | Dark | Light |
| --- | --- | --- |
| `right` | #5AA9F0 | #1767B0 |
| `on-right`, letters on a `near` tile | #0F1113 | #FFFFFF |
| `near` | #F0A24A | #8F4C00 |
| `absent` | #2A2F35 | #D9DBDD |
| `on-absent` | #AEB6BF | #454B53 |

**Tiles of 2048** go from gray over yellow to green, or over blue to orange in the other scheme: `--tile-1` to `--tile-11` with `--on-tile-…` in `theme.css`. From 2048 on a tile has the color of the text. A test holds 4.5 to 1 for each number.

**Right and wrong place differ by color.** The owner chose solid tiles, and green and yellow, as the default on December 31, 2026. Players who cannot tell green from yellow have blue and orange, and for anyone who needs a shape there is the outline. Both are in the settings, and screen readers say every state:

| State | Look | Spoken as |
| --- | --- | --- |
| Right place | Solid green, dark letter | "A, right place" |
| Wrong place | Solid yellow, dark letter. A yellow outline if the player chooses it | "C, wrong place" |
| Not in the word | Dim gray fill, gray letter | "S, not in word" |
| Typed, not sent | Gray outline, main text color | "R" |
| Empty | Faint outline | "empty" |

The calendar uses shapes: solid green for solved, yellow outline for missed, a green corner for in progress, gray outline for played in a room, and plain for unplayed.

## Type, spacing and motion

- **Typeface:** Atkinson Hyperlegible Next, made to keep similar letters apart, which suits a letter game. It is free under the [Open Font License](https://fontsource.org/fonts/atkinson-hyperlegible-next/about) with weights from 200 to 800. Host the file yourself. Use its Mono version for clocks and tables.
- **Sizes:** 12, 14, 16 (body), 20 and 28 px. Weights 400, 600 and 700 only.
- **Spacing:** 4, 8, 12, 16, 24, 32 and 48 px. Corners are 4 px on tiles and keys, 6 on buttons, 8 on panels.
- **Tiles:** up to 72 px times the zoom, or what the window leaves beside the keys, down to 36 px. Below that, in landscape or with enlarged text, the page scrolls instead of shrinking further.
- **Keys:** 8% of the window's height, 8.6% on phones, between 54 px and 72 px times the zoom. 44 px in windows below 560 px. At a 360 px width they are 30 px wide, with 4 px gaps. The large keyboard adds 8 px to the height.
- **Board and keyboard** stay 8 px apart, 12 px on large windows. Spare height goes above and below them. Messages lie over this gap.
- **Zoom:** 100, 110, 125, 150, 175 or 200%, for the board and the keyboard only. The control stands at the top right of the game, and keeps its place while the game grows. It shows on windows from 1,024 px with a mouse, and offers only steps at which nothing scrolls. Where no larger step fits, it is not there.
- **Touch size:** buttons 44 px high. The three above the board are quieter: 36 px, or 32 px in windows up to 720 px high, with 5 px more above and below that also take a tap. Together they are as wide as the board.
- **Board of 2048:** 460 px at most, times its own zoom, or what the window leaves.
- **Widths:** the archive stops at 1,120 px and the game at 600 px times the zoom. Layout changes at 640 and 1,024 px.
- **Motion:** a tile takes 400 ms to show its result, each one 200 ms after the last, 1.2 seconds in all. Typing goes on meanwhile. Sheets take 160 ms. A rejected word shakes once, by 4 px. In 2048 tiles slide for 100 ms, then the new and the joined ones grow for 120 ms, by `translate`, `scale` and `opacity` only. Nothing else moves. With reduced motion on, results appear at once and tiles jump.

## Keeping it plain

- No gradients, glow, blurred glass, floating shapes, sparkles, mascots, emoji in the interface, or confetti.
- Parts of a page that belong together share a panel: one thin outline, 8 px corners, `surface` behind. Never a panel in a panel, and no pill-shaped labels.
- One panel at most stands out, by a 4 px edge on its left: green for what is live or next, yellow for what waits for an answer.
- Tiles are the ornament of this site. The code of a room, the first letter of a name and the places on a board are tiles, in the colors that a guess would have. A chosen option has a green outline.
- One filled button per screen. Everything else is an outline or a text link.
- Icons only where a word will not fit, always with a label for screen readers.
- Write like a person: "Not in the word list", "Solved in 4", "Room is full". No exclamation marks.
- Put real states in the design from the first day: 0 games, 2,021 games, a 20-letter name, a lost connection.

## Accessibility

- Everything works by keyboard with a visible 2 px focus ring.
- In a game, Backspace takes away one letter, and Ctrl+Backspace (or Cmd) the whole row that is being typed.
- The board is announced row by row after each guess, for example "Guess 2: B not in word, R right place, A right place, C wrong place, E right place".
- Every row of the board and every day of the calendar has a spoken label. Finished, missed and unplayed days are spoken, not just colored.
- Text can grow to 200% without losing controls.
- Room deadlines are the one hard time limit. The host can choose 5 minutes, and solo play has no limit at all.
- Settings include outlined tiles for letters in the wrong place, a high-contrast set, a larger keyboard, and reduced motion.
