import { type FriendResult, mark, statusOf } from '@games/core'
import { useQuery } from '@tanstack/react-query'
import { GameLink } from '../app/game-link.tsx'
import { useAccount } from '../lib/account.ts'
import { fetchOwn } from '../lib/friends.ts'
import controls from '../ui/controls.module.css'
import { Dialog } from '../ui/dialog.tsx'
import { ErrorText } from '../ui/error-text.tsx'
import { Initial } from '../ui/initial.tsx'
import styles from './friends-results.module.css'

/** Asks the server only when someone wants to know, not after every game. */
export function FriendsResults({ no, answer }: { no: number; answer: string }) {
  const account = useAccount()
  if (!account || account.ended) return null
  return (
    <Dialog button="How friends did" className={styles.open} title={`Friends on #${no}`}>
      <Results no={no} answer={answer} />
    </Dialog>
  )
}

function Results({ no, answer }: { no: number; answer: string }) {
  const id = useAccount()?.id
  const { data, error } = useQuery({
    queryKey: ['friends', id, 'puzzle', no],
    queryFn: ({ signal }) => fetchOwn<FriendResult[]>(`/api/friends/puzzles/${no}`, { signal }),
  })
  if (error && !data) return <ErrorText error={error} />
  if (!data) return <p>Loading</p>
  if (data.length === 0) {
    return (
      <>
        <p>None of your friends has finished this one yet.</p>
        <GameLink className={controls.button} to="/friends">
          Go to your friends
        </GameLink>
      </>
    )
  }
  return (
    <ul className={styles.results}>
      {data.map(({ username, name, guesses }) => (
        <li key={username}>
          <Initial name={name} />
          <span className={styles.name}>{name}</span>
          <span>
            {statusOf(guesses, answer) === 'won' ? `Solved in ${guesses.length}` : 'Missed'}
          </span>
          <span className={styles.colors} aria-hidden="true">
            {guesses
              .flatMap((guess) => mark(guess, answer))
              .map((color, i) => (
                <span key={i} data-mark={color} />
              ))}
          </span>
        </li>
      ))}
    </ul>
  )
}
