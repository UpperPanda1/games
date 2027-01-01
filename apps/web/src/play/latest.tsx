import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { PackProblem } from '../app/problem.tsx'
import { refreshPack, usePack, useWords } from '../lib/queries.ts'

/** How long to wait for news when there is a copy of the puzzles on the device. */
const PATIENCE = 1500

/**
 * The first page: straight to the newest puzzle. It gets the puzzle's own address, so a new day
 * never takes the place of a game that someone is in the middle of.
 */
export function Latest() {
  const pack = usePack()
  const client = useQueryClient()
  const { search } = useLocation()
  const [waiting, setWaiting] = useState(true)
  // The puzzle needs them next.
  useWords()
  // However new the copy is, a day may have come since.
  useEffect(() => {
    const go = () => setWaiting(false)
    refreshPack(client).then(go)
    const timer = setTimeout(go, PATIENCE)
    return () => clearTimeout(timer)
  }, [client])

  // The calendar was here once, and people have links to its months.
  if (/[?&]m=/.test(search)) return <Navigate to={`/archive${search}`} replace />
  if (pack.problem) return <PackProblem pack={pack} />
  if (!pack.data || (waiting && navigator.onLine !== false)) {
    return <main aria-busy="true" />
  }
  return <Navigate to={`/play/past/${pack.data.count - 1}`} replace />
}
