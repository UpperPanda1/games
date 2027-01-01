const DAY_MS = 86_400_000
const FIRST_DAY = Date.UTC(2021, 5, 19)
/** At 12:00 UTC on the next day, a date has ended everywhere on Earth. */
const ENDS_AFTER = 1.5 * DAY_MS

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** The calendar date of a past puzzle, as YYYY-MM-DD. */
export function dayOf(no: number): string {
  return new Date(FIRST_DAY + no * DAY_MS).toISOString().slice(0, 10)
}

/** The number of the puzzle on a YYYY-MM-DD date, or null if there is none. */
export function numberOf(day: string): number | null {
  const match = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day)
  return match ? numberFor(Number(match[1]), Number(match[2]), Number(match[3])) : null
}

function numberFor(year: number, month: number, date: number): number | null {
  const time = Date.UTC(year, month - 1, date)
  const real = new Date(time)
  // Date.UTC rolls February 30 over into March, so check that nothing moved.
  if (real.getUTCMonth() !== month - 1 || real.getUTCDate() !== date) return null
  return time < FIRST_DAY ? null : (time - FIRST_DAY) / DAY_MS
}

/** How many puzzles are of a day that has ended everywhere. They are numbered 0 to count - 1. */
export function endedCount(now: number): number {
  return Math.max(0, Math.floor((now - FIRST_DAY - ENDS_AFTER) / DAY_MS) + 1)
}

/** How many puzzles are of a day that has at least begun somewhere on Earth, which is first at UTC+14. */
export function begunCount(now: number): number {
  return endedCount(now + ENDS_AFTER + (14 / 24) * DAY_MS)
}

/**
 * Puzzles meant by what someone typed: a number, a date, "today" or "yesterday".
 * Two results mean that day and month could be read either way.
 */
export function findPuzzles(
  text: string,
  { count, today }: { count: number; today: string },
): number[] {
  const found = candidates(text.trim().toLowerCase(), today)
  return [...new Set(found)].filter((no): no is number => no !== null && no < count)
}

function candidates(text: string, today: string): (number | null)[] {
  if (/^#?\d{1,5}$/.test(text)) return [Number(text.replace('#', ''))]
  if (text === 'today') return [numberOf(today)]
  if (text === 'yesterday') {
    const now = numberOf(today)
    return now ? [now - 1] : []
  }
  if (/^\d{4}-\d\d-\d\d$/.test(text)) return [numberOf(text)]

  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text)
  if (numeric) {
    const [a, b, year] = [Number(numeric[1]), Number(numeric[2]), Number(numeric[3])]
    return [numberFor(year, b, a), numberFor(year, a, b)]
  }

  const named =
    /^(?<d>\d{1,2})(?:st|nd|rd|th)?\s+(?<m>[a-z]{3,}),?\s+(?<y>\d{4})$/.exec(text) ??
    /^(?<m>[a-z]{3,})\s+(?<d>\d{1,2})(?:st|nd|rd|th)?,?\s+(?<y>\d{4})$/.exec(text)
  const month = MONTHS.indexOf(named?.groups?.m?.slice(0, 3) ?? '')
  if (month === -1) return []
  return [numberFor(Number(named?.groups?.y), month + 1, Number(named?.groups?.d))]
}
