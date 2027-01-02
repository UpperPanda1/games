import { GAME_2048, gameAt } from '../app/games.ts'
import { createSync } from './create-sync.ts'
import {
  batch2048,
  countUnsent2048,
  encode2048,
  hasUnsentEnded2048,
  onList2048,
  revision2048,
  type Saved2048,
  store2048,
} from './games-2048.ts'

const games = createSync<string, Saved2048>({
  path: '/api/sync/2048',
  active: () => gameAt(window.location.pathname) === GAME_2048,
  batch: batch2048,
  encode: encode2048,
  revision: revision2048,
  store: store2048,
  onChange: onList2048,
  hasUnsent: () => countUnsent2048() > 0,
  hasUnsentFinished: hasUnsentEnded2048,
})

export const { sync: sync2048, wake: wake2048, start: startSync2048 } = games
