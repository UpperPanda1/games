# Word archive

Play every past daily word puzzle since June 2021, alone or in a live room with friends. "Word archive" is a working title. It stands at `/words`. At `/2048` is the game 2048 with the same accounts and friends, and a landing page leads to both.

This is an independent, unofficial project. The New York Times owns the Wordle trademark.

## Run it

You need Node 22.22 or newer and pnpm 10.

```
pnpm install
pnpm dev
```

Then open http://localhost:5173. To play a room by yourself, open its link in a second browser or a private window.

The owner's page is at `/admin`, and the local key is in `apps/api/.dev.vars`.

`pnpm check` looks at style and types, `pnpm test` runs the tests, and `pnpm e2e` runs the browser tests.

## Read more

- [HANDOFF.md](HANDOFF.md): where the project stands and what comes next
- [PROMPT.md](PROMPT.md): a ready prompt for a new Claude session
- [DEPLOYMENT.md](DEPLOYMENT.md): putting it online with Cloudflare, step by step
- [CLAUDE.md](CLAUDE.md): rules, layout and lessons for anyone who changes the code
- [docs/plan.md](docs/plan.md): features, decisions, costs and build order
- [docs/design.md](docs/design.md): screens, colors and type
- [docs/build-reference.md](docs/build-reference.md): tables, routes, and room messages
- [data/ATTRIBUTION.md](data/ATTRIBUTION.md): where the puzzles and words come from

Licensed under GPL-3.0.
