# Phase 0: prepare

Goal: prove the parts most likely to fail before building the full site. These are the puzzle data, the word lists, the rules, and a live room that survives a dropped connection.

## Hosting check: Workers, not Pages

Cloudflare Pages was the first wish. Its own documentation says a Pages project [cannot create a Durable Object](https://developers.cloudflare.com/pages/functions/bindings/#durable-objects), and live rooms need one. Pages also has no scheduled jobs, which the reminder and backup need. It would take a second Worker beside the Pages project, with two deploys to keep in step.

One Worker with static files does all of it: page loads are free and unlimited as on Pages, and one command deploys the site, the API and the rooms together. The only thing lost is that a custom domain must use Cloudflare's name servers.

## Choices that shape the code

| Choice                                                                | Reason                                                                                                        |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| One Vite build makes the browser files and the Worker                 | One dev command, one deploy, the real runtime in development                                                  |
| A pack is one database row holding all its answers, five letters each | A visitor costs 1 row read, not 2,020. The free plan allows 5 million a day                                   |
| The server cuts the pack by date                                      | A day opens at 12:00 UTC the next day with no job to run                                                      |
| Word lists are sorted text files, searched in place                   | No set to build at start, and the same file serves browser, Worker and tests                                  |
| A room sends each player one full view after every change             | A missed message cannot leave a player out of step. Views are about 1 to 3 KB, and outgoing messages are free |
| The room rules are one pure function, `step(state, event)`            | Every case can be tested without a network or a clock                                                         |
| Migrations are written by hand                                        | The tables use `WITHOUT ROWID` and checks that the generator cannot write                                     |
| Solo games are kept in local storage, one key per puzzle              | 2,020 games come to about 100 KB. Reading it is instant, so the calendar never flashes                        |

## Result, December 31, 2026

| Goal | Outcome |
| --- | --- |
| Puzzle file | 2,020 puzzles, #0 to #2019, each in at least two public lists and none disagreeing. No gap in numbers or dates |
| Word lists | 713 easy, 1,461 up to normal, 2,129 with harder words, 8,891 accepted guesses. Every room word was read, and about 100 removed |
| Rules | Marking, hard mode, points, dates, packs and rooms, with 200 simulated rooms where people drop, return and guess at random |
| Live room | Two separate browsers play a round. A refresh, a restart of the room and a lost connection keep the board |
| Screens | Calendar, solo game, settings and rooms, checked at 360 and 1280 px in dark and light, with no accessibility error found by axe |
| Second review | 14 findings, all fixed. None of them leaked an answer |

**Processor time.** The free plan allows 10 ms for each request. These are the heaviest steps, measured in Node on a cloud machine:

| Step | Typical | Slowest 1% |
| --- | --- | --- |
| Encode the whole pack for a visitor | 0.1 ms | 0.7 ms |
| Draw 10 room words from 2,020 | 0.1 ms | 0.6 ms |
| One guess in a room of eight, with all eight views | 0.1 ms | 0.4 ms |
| Check 200 imported games of six guesses in hard mode | 3.0 ms | 4.5 ms |

**Download.** The first page is 120 KB of script and 4 KB of styles, compressed, plus 33 KB of font. The word list (23 KB) and the room screens (7 KB) load when needed.

## Not proven yet

- **Nothing has run on Cloudflare itself.** Local tests use the same runtime, but real processor time, delays between countries and the first deploy are still to be seen. A rehearsal of the deploy (`--dry-run`) passed.
- **Sign-in was not measured,** because it arrives in phase 2. Measure it there first.
- **Real phones and a screen reader** have not been tried. The browser tests use Chrome with a phone-sized window.
- **The site name** is a placeholder, "Word archive".
