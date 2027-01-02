import { useEffect, useState } from 'react'

/** The longest that a timer can wait, over three weeks. */
const LONGEST = 2 ** 31 - 1

/** Whether the host may end what is under way by now. Only the clock changes that. */
export function useMayEnd(from: number | null, offset: number): boolean {
  const [, look] = useState(0)
  useEffect(() => {
    if (from === null) return
    const wait = Math.min(Math.max(0, from - Date.now() - offset), LONGEST)
    const timer = setTimeout(() => look((n) => n + 1), wait)
    return () => clearTimeout(timer)
  }, [from, offset])
  return from !== null && Date.now() + offset >= from
}
