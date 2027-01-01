// Adds missing days through the admin API, only when both public lists give the same word.
// Words are never printed, so that the logs hold no spoilers.
const WRDL = 'https://raw.githubusercontent.com/mfilej/wrdl/HEAD/solutions.txt'
const SITE =
  'https://raw.githubusercontent.com/lg2000a/wordle-website/HEAD/data/wordle-answers-database.json'

const { SITE_URL, ADMIN_KEY } = process.env
if (!SITE_URL || !ADMIN_KEY) throw new Error('Set SITE_URL and ADMIN_KEY')

async function get(url, options = {}) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(20_000) })
}

async function read(url) {
  const response = await get(url)
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.text()
}

// A parser's own message quotes the text, which here holds answers.
function parse(text, what) {
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`${what} is not valid JSON`)
  }
}

async function admin(path, body, retry = true) {
  const response = await get(new URL(`/api/admin${path}`, SITE_URL), {
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
    headers: { authorization: `Bearer ${ADMIN_KEY}`, 'content-type': 'application/json' },
  })
  // The site takes 30 requests a minute, which a long catch-up passes.
  if (response.status === 429 && retry) {
    await new Promise((done) => setTimeout(done, 61_000))
    return admin(path, body, false)
  }
  const data = parse(await response.text(), `The site's answer (${response.status})`)
  // The server's message can contain the word, so only its code is shown.
  if (!response.ok) {
    throw new Error(`The site answered ${response.status} ${data.error?.code ?? ''}`)
  }
  return data
}

const [wrdlText, siteText] = await Promise.all([read(WRDL), read(SITE)])
const first = new Map(
  wrdlText
    .trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+/)),
)
const second = parse(siteText, 'The second list').answers
if (!second) throw new Error('The second list has changed its shape')

let overview = await admin('')
while (true) {
  const { no, day } = overview.next
  const a = first.get(day)?.toLowerCase()
  const entry = second[no]
  const b = entry?.date === day ? entry.answer.toLowerCase() : undefined
  if (!a || !b) break
  if (a !== b) throw new Error(`The lists disagree on #${no} (${day}). Check it by hand`)
  if (!/^[a-z]{5}$/.test(a)) throw new Error(`#${no} is not a five-letter word`)
  overview = await admin('/puzzles', { no, answer: a, again: a, confirm: false })
  console.log(`Added #${no} (${day})`)
}

if (overview.due > 0) {
  throw new Error(
    `${overview.due} due day(s) not added: a list does not have #${overview.next.no} yet`,
  )
}
console.log('Up to date')
