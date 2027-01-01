import { createWordList, decodePack, type Pack, type WordList } from '@games/core'
import { QueryClient, useQuery } from '@tanstack/react-query'
import { PAST } from '../site.ts'
import { erasePack, loadPack, savePack } from './saved-pack.ts'

const MINUTE = 60_000

export function createQueryClient({ retryDelay }: { retryDelay?: number } = {}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: 2,
        staleTime: 5 * MINUTE,
        // The default waits in silence while the browser thinks it is offline. Trying shows
        // the saved copy, or says what is wrong.
        networkMode: 'always',
        ...(retryDelay !== undefined && { retryDelay }),
      },
      mutations: { networkMode: 'always' },
    },
  })
}

export class RequestError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Long enough for a slow phone, and short enough that a sync never waits for good. */
const GIVE_UP = 20_000

/** Throws the server's own message for a failed request, so that screens can show it. */
export async function request(path: string, init?: RequestInit): Promise<Response> {
  const signal = init?.signal ?? AbortSignal.timeout(GIVE_UP)
  const response = await fetch(path, { ...init, signal }).catch(() => {
    throw new RequestError(0, 'offline', 'There is no connection')
  })
  if (response.ok) return response
  const body: { error?: { code?: string; message?: string } } | null = await response
    .json()
    .catch(() => null)
  const { code = '', message = 'The server did not answer' } = body?.error ?? {}
  throw new RequestError(response.status, code, message)
}

export interface PackState {
  /** Missing while loading, and when there is a problem. */
  data: Pack | undefined
  /** Why there are no puzzles. A failed refresh is none, so a running game goes on. */
  problem: string | null
  /** Asking the server right now, for the first time or for news. */
  fetching: boolean
  retry(): Promise<unknown>
}

/** The puzzles: at once from this device if it has them, and fresh from the server after. */
export function usePack(): PackState {
  const { data, error, isFetching, refetch } = useQuery<Pack | null>({
    queryKey: ['pack', PAST],
    queryFn: fetchPack,
    initialData: () => loadPack()?.pack,
    initialDataUpdatedAt: () => loadPack()?.savedAt,
    // For someone who plays on for hours without leaving the page.
    refetchInterval: 15 * MINUTE,
  })
  const withdrawn = data === null
  return {
    data: data ?? undefined,
    problem: withdrawn ? 'These puzzles are not available' : data ? null : (error?.message ?? null),
    fetching: isFetching,
    retry: refetch,
  }
}

/** Asks the server again, however new the copy on this device is. */
export function refreshPack(client: QueryClient): Promise<void> {
  return client.prefetchQuery({ queryKey: ['pack', PAST], queryFn: fetchPack, staleTime: 0 })
}

/** Null means that the owner switched the puzzles off. As an answer, not an error, it lasts. */
async function fetchPack(): Promise<Pack | null> {
  try {
    // Always asks the server, which mostly answers "nothing new". A copy from the browser's own
    // cache could be older than the off switch.
    const response = await request(`/api/packs/${PAST}`, { cache: 'no-cache' })
    const body = await response.text()
    const pack = decodePack(body)
    if (pack.count === 0) throw new Error('There are no puzzles yet')
    savePack(body)
    return pack
  } catch (error) {
    if (!(error instanceof RequestError && error.code === 'pack_off')) throw error
    erasePack()
    return null
  }
}

/** Loaded apart from the page, because the calendar does not need 50 KB of words. */
export function useWords() {
  return useQuery<WordList>({
    queryKey: ['words'],
    queryFn: async () => {
      const { default: text } = await import('../../../../data/words/accepted.txt?raw')
      return createWordList(text)
    },
    staleTime: Number.POSITIVE_INFINITY,
  })
}
