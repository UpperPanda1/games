import { openCount } from '@games/core'
import { Navigate, useLocation } from 'react-router'
import { PackProblem } from '../app/problem.tsx'
import { usePack } from '../lib/queries.ts'

/**
 * The first page: straight to the newest puzzle. It gets the puzzle's own address, so a new day
 * never takes the place of a game that someone is in the middle of.
 */
export function Latest() {
  const pack = usePack()
  const { search } = useLocation()
  // The calendar was here once, and people have links to its months.
  if (/[?&]m=/.test(search)) return <Navigate to={`/archive${search}`} replace />
  if (pack.problem) return <PackProblem pack={pack} />
  // The copy on this device can be from yesterday.
  const behind = pack.data && pack.data.count < openCount(Date.now())
  if (!pack.data || (behind && pack.fetching && navigator.onLine !== false)) {
    return <main aria-busy="true" />
  }
  return <Navigate to={`/play/past/${pack.data.count - 1}`} replace />
}
