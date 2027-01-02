import type { Me } from '@games/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { currentAccount, setAccount } from './account.ts'
import { forgetEverything } from './all-games.ts'
import { RequestError, request } from './queries.ts'

const ME = ['me']

/** Asks the server who is signed in. Only for screens that need it, not for every visit. */
export function useMe() {
  return useQuery<Me>({
    queryKey: ME,
    queryFn: async ({ signal }) => {
      const me: Me = await (await request('/api/me', { signal })).json()
      signal.throwIfAborted()
      return remember(me)
    },
  })
}

/** Takes over an answer that came with another request. */
export function useRemember() {
  const client = useQueryClient()
  return (me: Me) => {
    // An older answer that is still on its way must not replace this one.
    void client.cancelQueries({ queryKey: ME })
    client.setQueryData<Me>(ME, remember(me))
  }
}

/** Takes an account off this browser after the server has let go of it. */
export function useForget() {
  const client = useQueryClient()
  return (which: 'sent' | 'all') => {
    void client.cancelQueries({ queryKey: ME })
    forgetEverything(which)
    return client.resetQueries({ queryKey: ME })
  }
}

/** For requests that need a session: if there is none, the page asks to sign in again. */
export function noteEnd(error: Error): void {
  const account = currentAccount()
  const over = error instanceof RequestError && error.code === 'signed_out'
  if (over && account) setAccount({ ...account, ended: true })
}

/** Keeps the browser's own note of the account in step with the server. */
function remember(me: Me): Me {
  const known = currentAccount()
  if (me.account) {
    // Someone else used this browser before, and their session is over.
    if (known && known.id !== me.account.id) forgetEverything('sent')
    setAccount(me.account)
  }
  // Signing out clears the note itself. If it is still there, the session has run out.
  else if (known) setAccount({ ...known, ended: true })
  return me
}
