import { addDays, type List, readDated, readNumbered, type Site } from './public-lists.ts'

/** Adds missing days through the owner's API, for `.github/workflows/add-days.yml`. */
const LISTS: readonly [url: string, read: (text: string) => List][] = [
  ['https://raw.githubusercontent.com/mfilej/wrdl/HEAD/solutions.txt', readDated],
  [
    'https://raw.githubusercontent.com/lg2000a/wordle-website/HEAD/data/wordle-answers-database.json',
    readNumbered,
  ],
]
const { SITE_URL, ADMIN_KEY, ALARM } = process.env

const get = (url: string | URL, init: RequestInit = {}) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(20_000) })

/** One list is enough, so the other one may be out of reach. */
async function load([url, read]: (typeof LISTS)[number]): Promise<List> {
  const text = await get(url)
    .then((response) => (response.ok ? response.text() : ''))
    .catch(() => '')
  const list = read(text)
  console.log(`${list.size} days in ${new URL(url).pathname}`)
  return list
}

/** The server's own message can hold a word, so only its code is passed on. */
async function call(path: string, body?: unknown) {
  const response = await get(new URL(`/api/admin${path}`, SITE_URL), {
    headers: { authorization: `Bearer ${ADMIN_KEY}`, 'content-type': 'application/json' },
    ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }),
  })
  const answer = await response.json().catch(() => null)
  return response.ok && answer
    ? answer
    : { refused: String(answer?.error?.code ?? response.status) }
}

const site: Site = {
  async overview() {
    const answer = await call('')
    if ('refused' in answer) throw new Error(`The site refused the key (${answer.refused})`)
    return answer
  },
  add: (no, word) => call('/puzzles', { no, answer: word, again: word }),
}

async function run(): Promise<string | null> {
  if (!SITE_URL || !ADMIN_KEY) return 'SITE_URL and ADMIN_KEY are not both set'
  const { added, problem } = await addDays(await Promise.all(LISTS.map(load)), site)
  console.log(added.length > 0 ? `Added #${added.join(', #')}` : 'Nothing to add')
  return problem
}

const problem = await run().catch((error: Error) => error.message)
if (problem) {
  // A late list is normal, so only the daily run fails and sends an email.
  console.log(`::${ALARM === 'true' ? 'error' : 'notice'}::${problem}`)
  if (ALARM === 'true') process.exitCode = 1
}
