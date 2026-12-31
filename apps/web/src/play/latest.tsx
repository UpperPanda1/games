import { openCount } from '@games/core'
import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { PackProblem } from '../app/problem.tsx'
import { usePack, useWords } from '../lib/queries.ts'

/** How long to wait for today's puzzle when the one of yesterday is on the device. */
const PATIENCE = 1500

/**
 * The first page: straight to the newest puzzle. It gets the puzzle's own address, so a new day
 * never takes the place of a game that someone is in the middle of.
 */
export function Latest() {
  const pack = usePack()
  const { search } = useLocation()
  const [waiting, setWaiting] = useState(true)
  // The puzzle needs them next.
  useWords()
  useEffect(() => {
    const timer = setTimeout(() => setWaiting(false), PATIENCE)
    return () => clearTimeout(timer)
  }, [])

  // The calendar was here once, and people have links to its months.
  if (/[?&]m=/.test(search)) return <Navigate to={`/archive${search}`} replace />
  if (pack.problem) return <PackProblem pack={pack} />
  const behind = pack.data && pack.data.count < openCount(Date.now())
  if (!pack.data || (behind && waiting && pack.fetching && navigator.onLine !== false)) {
    return <main aria-busy="true" />
  }
  return <Navigate to={`/play/past/${pack.data.count - 1}`} replace />
}
