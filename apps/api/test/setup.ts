import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { rebuildPack } from '../src/packs.ts'

/** Made-up words, so that no test holds a real past answer on its real number. */
export const WORDS = [
  'zebra',
  'mango',
  'tulip',
  'otter',
  'piano',
  'quilt',
  'robin',
  'sugar',
  'viola',
  'uncle',
]

await applyD1Migrations(env.DB, env.MIGRATIONS)
await env.DB.batch([
  env.DB.prepare('DELETE FROM puzzles'),
  ...WORDS.map((answer, no) =>
    env.DB.prepare('INSERT INTO puzzles (pack, no, day, answer) VALUES (?, ?, ?, ?)').bind(
      'past',
      no,
      `2021-07-${String(no + 1).padStart(2, '0')}`,
      answer,
    ),
  ),
  rebuildPack(env.DB, 'past'),
])
