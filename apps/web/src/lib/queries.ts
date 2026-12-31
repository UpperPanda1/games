import { createWordList, decodePack, type Pack, type WordList } from '@games/core'
import { QueryClient, useQuery } from '@tanstack/react-query'
import { PAST } from '../site.ts'

const MINUTE = 60_000

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 2, staleTime: 5 * MINUTE } },
})

export class RequestError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Throws the server's own message for a failed request, so that screens can show it. */
export async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(path, init)
  if (response.ok) return response
  const body: { error?: { message?: string } } | null = await response.json().catch(() => null)
  throw new RequestError(response.status, body?.error?.message ?? 'The server did not answer')
}

export function usePack() {
  return useQuery<Pack>({
    queryKey: ['pack', PAST],
    queryFn: async () => decodePack(await (await request(`/api/packs/${PAST}`)).text()),
    retry: (tries, error) => tries < 2 && !(error instanceof RequestError && error.status === 404),
  })
}

/**
 * Whether a screen cannot go on. A failed refresh is no reason to stop a running game,
 * unless the server says that the puzzles were withdrawn.
 */
export function cannotPlay(pack: ReturnType<typeof usePack>): boolean {
  const withdrawn = pack.error instanceof RequestError && pack.error.status === 404
  return withdrawn || (pack.isError && pack.data === undefined)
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
