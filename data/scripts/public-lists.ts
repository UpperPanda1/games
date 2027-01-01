import { numberOf } from '../../packages/core/src/dates.ts'

/** The word of each puzzle number that a list has. */
export type List = ReadonlyMap<number, string>

interface Overview {
  next: { no: number }
  due: number
}

export interface Site {
  overview(): Promise<Overview>
  add(no: number, word: string): Promise<Overview | { refused: string }>
}

const WORD = /^[a-z]{5}$/
/** How many days back the lists are compared, for a mistake that one of them has corrected. */
const LOOK_BACK = 3

/** Lines like `2026-12-30 MANGO`. */
export function readDated(text: string): List {
  const list = new Map<number, string>()
  for (const line of text.split('\n')) {
    const [day = '', word = ''] = line.trim().toLowerCase().split(/\s+/)
    const no = numberOf(day)
    if (no !== null && WORD.test(word)) list.set(no, word)
  }
  return list
}

/** JSON like `{"answers": {"2020": {"date": "2026-12-30", "answer": "MANGO"}}}`. */
export function readNumbered(text: string): List {
  const list = new Map<number, string>()
  for (const [no, entry] of Object.entries(Object(parse(text)?.answers))) {
    const { date, answer } = Object(entry)
    if (typeof date !== 'string' || typeof answer !== 'string') continue
    const word = answer.toLowerCase()
    if (numberOf(date) === Number(no) && WORD.test(word)) list.set(Number(no), word)
  }
  return list
}

function parse(text: string): { answers?: unknown } | null {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/**
 * Adds every day that one of the lists has, in order. `problem` is what the owner has to look at.
 * It never holds a word, because anyone can read the log.
 */
export async function addDays(
  lists: readonly List[],
  site: Site,
): Promise<{ added: number[]; problem: string | null }> {
  const added: number[] = []
  const wordsOf = (no: number) => new Set(lists.flatMap((list) => list.get(no) ?? []))
  let { next, due } = await site.overview()
  const recent = next.no - LOOK_BACK

  while (true) {
    const [word, other] = wordsOf(next.no)
    if (!word || other) break
    const answer = await site.add(next.no, word)
    if ('refused' in answer) {
      if (answer.refused === 'too_early') break
      const why =
        answer.refused === 'confirm'
          ? 'its word is not in the word list. Add it on /admin if it is right'
          : `the site refused it (${answer.refused})`
      return { added, problem: `#${next.no} was not added: ${why}` }
    }
    added.push(next.no)
    ;({ next, due } = answer)
  }

  const differ = [...new Set(lists.flatMap((list) => [...list.keys()]))]
    .filter((no) => no >= recent && wordsOf(no).size > 1)
    .map((no) => `#${no}`)
  const problems = [
    ...(differ.length > 0 ? [`The lists differ on ${differ.join(', ')}`] : []),
    ...(due > 0 && wordsOf(next.no).size === 0
      ? [`#${next.no} has ended, and no list has it`]
      : []),
  ]
  return { added, problem: problems.join('. ') || null }
}
