import {
  type AdminOverview,
  begunCount,
  dayOf,
  endedCount,
  type Report,
  WORD_LENGTH,
} from '@games/core'
import { type Context, Hono } from 'hono'
import { type App, addressOf, fail, readJson, smallBody } from './http.ts'
import { packSwitch, puzzleEntry } from './messages.ts'
import { rebuildPack } from './packs.ts'
import { acceptedWords } from './room-words.ts'
import { judgeAgain } from './sync.ts'

const PACK = 'past'
/** A shorter secret could be guessed, so it counts as not set. */
const SHORTEST_KEY = 20
const MOST_REPORTS = 200

/** The owner's page. Everything here needs the secret key, and answers with a new overview. */
export const admin = new Hono<App>()

admin.use(async (c, next) => {
  const key = c.env.ADMIN_KEY ?? ''
  if (key.length < SHORTEST_KEY) return fail(c, 404, 'not_found', 'Not found')
  const { success } = await c.env.ADMIN.limit({ key: addressOf(c) })
  if (!success) return fail(c, 429, 'slow_down', 'Too many tries. Wait a minute')
  const given = c.req.header('authorization')?.replace(/^Bearer /, '') ?? ''
  if (!(await sameText(given, key))) return fail(c, 401, 'wrong_key', 'That is not the key')
  return next()
})

admin.get('/', overview)

admin.post('/puzzles', smallBody, async (c) => {
  const entry = puzzleEntry.safeParse(await readJson(c))
  if (!entry.success) return fail(c, 400, 'bad_request', 'The word needs five letters, A to Z')
  const { no, answer, again, confirm } = entry.data
  if (answer !== again) return fail(c, 400, 'not_the_same', 'The two words are not the same')

  const count = await storedCount(c.env.DB)
  if (no > count) return fail(c, 409, 'out_of_order', `Add #${count} first`)
  if (no >= begunCount(Date.now())) return fail(c, 409, 'too_early', 'That day has not begun yet')
  const doubts: string[] = []
  if (no < count) doubts.push(`#${no} already has a word, which this replaces.`)
  if (!acceptedWords.has(answer)) doubts.push(`${answer.toUpperCase()} is not in the word list.`)
  if (doubts.length > 0 && !confirm) return fail(c, 409, 'confirm', `${doubts.join(' ')} Go on?`)

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO puzzles (pack, no, day, answer) VALUES (?, ?, ?, ?)
       ON CONFLICT (pack, no) DO UPDATE SET answer = excluded.answer`,
    ).bind(PACK, no, dayOf(no), answer),
    rebuildPack(c.env.DB, PACK),
    ...(no < count ? [judgeAgain(c.env.DB, PACK, no, answer)] : []),
  ])
  console.log({ event: 'puzzle_saved', no })
  return overview(c)
})

admin.post('/pack', smallBody, async (c) => {
  const change = packSwitch.safeParse(await readJson(c))
  if (!change.success) return fail(c, 400, 'bad_request', 'Say whether the puzzles are on')
  const enabled = change.data.enabled ? 1 : 0
  await c.env.DB.prepare('UPDATE packs SET enabled = ? WHERE pack = ?').bind(enabled, PACK).run()
  console.log({ event: 'pack_switched', enabled })
  return overview(c)
})

/** Only what the owner has seen, because another report may have come in since. */
admin.delete('/reports', async (c) => {
  const upTo = Number(c.req.query('upTo'))
  if (!Number.isInteger(upTo) || upTo < 1) return fail(c, 400, 'bad_request', 'Say up to which one')
  await c.env.DB.prepare('DELETE FROM reports WHERE id <= ?').bind(upTo).run()
  return overview(c)
})

admin.delete('/reports/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM reports WHERE id = ?').bind(c.req.param('id')).run()
  return overview(c)
})

async function overview(c: Context<App>) {
  const [packs, reports] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare('SELECT enabled, length(answers) AS letters FROM packs WHERE pack = ?').bind(
      PACK,
    ),
    c.env.DB.prepare('SELECT id, sent_at AS sentAt, page, text FROM reports ORDER BY id DESC'),
  ])
  const pack = packs?.results[0] as { enabled: number; letters: number } | undefined
  const count = (pack?.letters ?? 0) / WORD_LENGTH
  const body: AdminOverview = {
    enabled: pack?.enabled === 1,
    count,
    next: { no: count, day: dayOf(count) },
    due: Math.max(0, endedCount(Date.now()) - count),
    reports: (reports?.results ?? []) as unknown as Report[],
  }
  c.header('cache-control', 'no-store')
  return c.json(body)
}

async function storedCount(db: D1Database): Promise<number> {
  const letters = await db
    .prepare('SELECT length(answers) AS letters FROM packs WHERE pack = ?')
    .bind(PACK)
    .first<number>('letters')
  return (letters ?? 0) / WORD_LENGTH
}

/** Compares hashes in constant time, so the answer's timing says nothing about the key. */
async function sameText(a: string, b: string): Promise<boolean> {
  const hash = (text: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  const [left, right] = await Promise.all([hash(a), hash(b)])
  return crypto.subtle.timingSafeEqual(left, right)
}

/** Returns false when so many reports wait that more would only fill the database. */
export async function addReport(
  db: D1Database,
  { page, text }: { page: string; text: string },
  now: number,
): Promise<boolean> {
  const { meta } = await db
    .prepare(
      `INSERT INTO reports (sent_at, page, text)
       SELECT ?, ?, ? WHERE (SELECT count(*) FROM reports) < ?`,
    )
    .bind(now, page, text, MOST_REPORTS)
    .run()
  return meta.changes > 0
}
