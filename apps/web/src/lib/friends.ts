import type { Circle } from '@games/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAccount } from './account.ts'
import { noteEnd } from './me.ts'
import { request } from './queries.ts'
import { setWaiting } from './requests.ts'

/** Rooms come and go, so a screen that shows them asks this often while someone looks at it. */
const LOOK_EVERY = 30_000

const keyOf = (id: string | undefined) => ['friends', id] as const

export async function fetchOwn<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await (await request(path, init)).json()
  } catch (error) {
    if (error instanceof Error) noteEnd(error)
    throw error
  }
}

function took(circle: Circle): Circle {
  setWaiting(circle.asked.length)
  return circle
}

/** Friends, their figures and rooms, and open requests. Asks nothing for someone signed out. */
export function useCircle({ live = false } = {}) {
  const account = useAccount()
  const signedIn = account !== null && !account.ended
  return useQuery({
    queryKey: keyOf(account?.id),
    queryFn: async ({ signal }) => took(await fetchOwn<Circle>('/api/friends', { signal })),
    enabled: signedIn,
    staleTime: LOOK_EVERY,
    refetchInterval: live && LOOK_EVERY,
  })
}

/** Something else about the player and the friends. Asked again after any change among them. */
export function useOwn<T>(path: string, key: readonly string[]) {
  const id = useAccount()?.id
  return useQuery({
    queryKey: [...keyOf(id), ...key],
    queryFn: ({ signal }) => fetchOwn<T>(path, { signal }),
    staleTime: LOOK_EVERY,
  })
}

export type FriendChange =
  { add: string } | { decline: string } | { remove: string } | { showRooms: boolean }

function send(change: FriendChange): Promise<Circle> {
  const json = (method: string, body: unknown): RequestInit => ({
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const at = (username: string) => `/api/friends/${encodeURIComponent(username)}`
  if ('add' in change) return fetchOwn('/api/friends', json('POST', { username: change.add }))
  if ('decline' in change) return fetchOwn(`${at(change.decline)}/decline`, json('POST', {}))
  if ('remove' in change) return fetchOwn(at(change.remove), { method: 'DELETE' })
  return fetchOwn('/api/friends', json('PATCH', change))
}

/** Every change answers with the new state, so nothing has to be asked again. */
export function useFriendChange() {
  const client = useQueryClient()
  const id = useAccount()?.id
  return useMutation({
    mutationFn: send,
    onSuccess: (circle) => {
      // An older answer that is still on its way must not replace this one.
      void client.cancelQueries({ queryKey: keyOf(id) })
      client.setQueryData(keyOf(id), took(circle))
      // Everything else about friends has a longer key that begins with this one.
      void client.invalidateQueries({
        queryKey: keyOf(id),
        predicate: ({ queryKey }) => queryKey.length > keyOf(id).length,
      })
    },
  })
}
