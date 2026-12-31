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

## Steps

- [ ] Workspace, strict types, Biome, tests, checks on every push
- [ ] `data/puzzles.csv`, compared in full across lists, with a check for gaps
- [ ] Room word lists filtered, read through, credited. Accepted guesses tested against popular openers
- [ ] `core`: marking, hard mode, points, dates, pack encoding, date search, room rules
- [ ] `api`: pack route, room creation, room object, tested in the real runtime
- [ ] `web`: calendar, solo game, room from lobby to results, settings
- [ ] Browser tests at 360 px and 1280 px, with an accessibility check
- [ ] Processor time measured where it can be
- [ ] Second review, then documents brought up to date
