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

/** Throws the server's own message for a failed request, so that screens can show it. */
export async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(path, init).catch(() => {
    throw new RequestError(0, 'offline', 'There is no connection')
  })
  if (response.ok) return response
  const body: { error?: { code?: string; message?: string } } | null = await response
    .json()
    .catch(() => null)
  const { code = '', message = 'The server did not answer' } = body?.error ?? {}
  throw new RequestError(response.status, code, message)
}

/** The puzzles: at once from this device if it has them, and fresh from the server after. */
export function usePack() {
  return useQuery<Pack>({
    queryKey: ['pack', PAST],
    queryFn: fetchPack,
    initialData: () => loadPack()?.pack,
    initialDataUpdatedAt: () => loadPack()?.savedAt,
    retry: (tries, error) => tries < 2 && !isWithdrawn(error),
  })
}

async function fetchPack(): Promise<Pack> {
  try {
    const body = await (await request(`/api/packs/${PAST}`)).text()
    const pack = decodePack(body)
    savePack(body)
    return pack
  } catch (error) {
    if (isWithdrawn(error)) erasePack()
    throw error
  }
}

function isWithdrawn(error: unknown): boolean {
  return error instanceof RequestError && error.code === 'pack_off'
}

/**
 * Whether a screen cannot go on. A failed refresh is no reason to stop a running game,
 * unless the server says that the puzzles were withdrawn.
 */
export function cannotPlay(pack: ReturnType<typeof usePack>): boolean {
  return isWithdrawn(pack.error) || (pack.isError && pack.data === undefined)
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
