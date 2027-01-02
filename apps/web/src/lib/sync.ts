import { decodeGames, encodeGames, SYNC_LIMIT } from '@games/core'
import { gameAt, WORDS } from '../app/games.ts'
import { PAST } from '../site.ts'
import { createSync } from './create-sync.ts'
import {
  currentGames,
  onGamesChange,
  revision,
  type SavedGame,
  storeSynced,
  toSynced,
} from './games.ts'

const unsent = () => [...currentGames()].filter(([, { sent }]) => !sent)

const words = createSync<number, SavedGame>({
  path: `/api/sync/${PAST}`,
  active: () => gameAt(window.location.pathname) === WORDS,
  batch: (except) =>
    new Map(
      unsent()
        .filter(([no]) => !except.has(no))
        .slice(0, SYNC_LIMIT),
    ),
  encode: (batch) => encodeGames([...batch].map(([no, game]) => toSynced(no, game))),
  revision,
  store(id, batch, { games, rev, rewound }) {
    const rows = decodeGames(games)
    if (!rows) throw new Error('The answer cannot be read')
    storeSynced(id, batch, rows, rev, rewound)
    return rows.map(({ no }) => no)
  },
  onChange: onGamesChange,
  hasUnsent: () => unsent().length > 0,
  hasUnsentFinished: () => unsent().some(([, { finishedAt }]) => finishedAt !== null),
})

export const { sync: syncGames, wake: wakeWords, start: startSync } = words
