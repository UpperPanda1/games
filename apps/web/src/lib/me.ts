import type { Me } from '@games/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { currentAccount, setAccount } from './account.ts'
import { forgetAccount } from './games.ts'
import { request } from './queries.ts'

const ME = ['me']

/** Asks the server who is signed in. Only for screens that need it, not for every visit. */
export function useMe() {
  return useQuery<Me>({
    queryKey: ME,
    queryFn: async () => remember(await (await request('/api/me')).json()),
    staleTime: 0,
  })
}

/** Takes over an answer that came with another request. */
export function useRemember() {
  const client = useQueryClient()
  return (me: Me) => client.setQueryData<Me>(ME, remember(me))
}

/** Keeps the browser's own note of the account in step with the server. */
function remember(me: Me): Me {
  const known = currentAccount()
  if (me.account) {
    // Someone else used this browser before, and their session is over.
    if (known && known.id !== me.account.id) forgetAccount('sent')
    setAccount(me.account)
  }
  // Signing out clears the note itself. If it is still there, the session has run out.
  else if (known) setAccount({ ...known, ended: true })
  return me
}
