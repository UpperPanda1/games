import {
  type Comparison,
  dayOf,
  type Friend,
  figure,
  LOSS_AS_GUESSES,
  type Ranking,
  type Shared,
} from '@games/core'
import { useQuery } from '@tanstack/react-query'
import { type CSSProperties, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { Problem } from '../app/problem.tsx'
import { useAccount } from '../lib/account.ts'
import { longDate } from '../lib/dates.ts'
import { fetchOwn, friendKey, useCircle, useFriendChange } from '../lib/friends.ts'
import { RequestError } from '../lib/queries.ts'
import { Arrow } from '../ui/arrow.tsx'
import controls from '../ui/controls.module.css'
import { ErrorText } from '../ui/error-text.tsx'
import { Initial } from '../ui/initial.tsx'
import { FriendRooms } from './friend-rooms.tsx'
import styles from './friends.module.css'

export function FriendPage() {
  const username = (useParams().username ?? '').toLowerCase()
  const account = useAccount()
  const signedIn = account !== null && !account.ended
  const { data, error, refetch } = useQuery({
    queryKey: friendKey(account?.id, username),
    queryFn: ({ signal }) =>
      fetchOwn<Comparison>(`/api/friends/${encodeURIComponent(username)}`, { signal }),
    enabled: signedIn,
  })
  const circle = useCircle().data
  const rooms = circle?.rooms.filter(({ friends }) => friends.includes(username)) ?? []

  if (!signedIn) return <Navigate to="/friends" replace />
  // Whoever is no friend any more, does not stay on the screen until the next visit.
  const over = error instanceof RequestError && error.code === 'no_friend'
  if (error && (!data || over)) {
    return (
      <Problem title="This friend did not load" retry={() => refetch()}>
        {error.message}.
      </Problem>
    )
  }
  if (!data) return <main className={styles.page} aria-busy="true" />
  const { friend, friendsSince } = data
  return (
    <main className={styles.page}>
      <title>{friend.name}</title>
      <div>
        <Link className={controls.back} to="/friends">
          <Arrow to="left" />
          Friends
        </Link>
        <div className={styles.profile}>
          <Initial name={friend.name} />
          <div>
            <h1>{friend.name}</h1>
            <p className={styles.muted}>
              {friend.name !== friend.username && `${friend.username}, `}friends since{' '}
              {longDate(new Date(friendsSince).toISOString().slice(0, 10))}
            </p>
          </div>
        </div>
      </div>
      {circle && <FriendRooms circle={{ ...circle, rooms }} />}
      <div className={styles.columns}>
        <Duel comparison={data} />
        <div className={styles.column}>
          <Figures you={data.you} friend={friend} />
          <Remove friend={friend} />
        </div>
      </div>
    </main>
  )
}

/** Everything about the puzzles that both have finished. */
function Duel({ comparison: { shared, friend } }: { comparison: Comparison }) {
  const { better, same, worse, gaps } = useMemo(() => sum(shared), [shared])
  if (shared.length === 0) {
    return (
      <section className={controls.panel}>
        <h2>You against {friend.name}</h2>
        <p className={styles.muted}>
          You have not finished the same puzzle yet. Play one that {friend.name} knows, and it shows
          here.
        </p>
      </section>
    )
  }
  return (
    <section className={controls.panel} aria-labelledby="duel">
      <h2 id="duel">You against {friend.name}</h2>
      <p className={styles.note}>
        On {shared.length.toLocaleString('en')}{' '}
        {shared.length === 1 ? 'puzzle that both of you have' : 'puzzles that both of you have'}{' '}
        finished
      </p>
      <dl className={styles.duel}>
        <div data-side="you">
          <dt>You better</dt>
          <dd>{better}</dd>
        </div>
        <div>
          <dt>The same</dt>
          <dd>{same}</dd>
        </div>
        <div data-side="friend">
          <dt>{friend.name} better</dt>
          <dd>{worse}</dd>
        </div>
      </dl>
      <Spread shared={shared} name={friend.name} />
      {gaps.length > 0 && (
        <>
          <h3>Biggest differences</h3>
          <ul className={styles.list}>
            {gaps.map(({ no, you, friend: theirs }) => (
              <li key={no}>
                <Link to={`/play/past/${no}`}>#{no}</Link>
                <span className={`${styles.who} ${styles.muted}`}>{longDate(dayOf(no))}</span>
                <span>
                  You {guesses(you)}, {friend.name} {guesses(theirs)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

const guesses = (n: number) => (n === LOSS_AS_GUESSES ? 'X' : n)
const FEW = 5

function sum(shared: readonly Shared[]) {
  const count = (test: (gap: number) => boolean) =>
    shared.filter(({ you, friend }) => test(friend - you)).length
  return {
    better: count((gap) => gap > 0),
    same: count((gap) => gap === 0),
    worse: count((gap) => gap < 0),
    gaps: shared
      .filter(({ you, friend }) => Math.abs(friend - you) > 1)
      .toSorted((a, b) => Math.abs(b.friend - b.you) - Math.abs(a.friend - a.you))
      .slice(0, FEW),
  }
}

/** Two bars for each number of guesses, on one scale. */
function Spread({ shared, name }: { shared: readonly Shared[]; name: string }) {
  const rows = Array.from({ length: LOSS_AS_GUESSES }, (_, i) => ({
    label: guesses(i + 1),
    you: shared.filter((game) => game.you === i + 1).length,
    friend: shared.filter((game) => game.friend === i + 1).length,
  }))
  const most = Math.max(...rows.flatMap(({ you, friend }) => [you, friend]))
  const bar = (count: number) => ({ '--share': count / most }) as CSSProperties
  return (
    <>
      <h3>Guesses needed</h3>
      <p className={styles.legend} aria-hidden="true">
        <span data-side="you">You</span>
        <span data-side="friend">{name}</span>
      </p>
      <ol className={styles.spread}>
        {rows.map(({ label, you, friend }) => (
          <li key={label}>
            <span aria-hidden="true">{label}</span>
            <span aria-hidden="true">
              <span className={styles.bar} data-side="you" style={bar(you)}>
                {you}
              </span>
              <span className={styles.bar} data-side="friend" style={bar(friend)}>
                {friend}
              </span>
            </span>
            <span className="sr-only">
              {label === 'X' ? 'Not solved' : `Solved in ${label}`}: you {you}, {name} {friend}
            </span>
          </li>
        ))}
      </ol>
    </>
  )
}

const ROWS: readonly { name: string; of: Ranking; show(value: number): string }[] = [
  { name: 'Points this week', of: 'week', show: String },
  { name: 'Average guesses', of: 'average', show: (value) => value.toFixed(2) },
  { name: 'Solved', of: 'solved', show: (value) => value.toLocaleString('en') },
  { name: 'Success', of: 'rate', show: (value) => `${Math.round(value)}%` },
  { name: 'Best streak', of: 'streak', show: String },
  { name: 'Rooms won', of: 'rooms', show: String },
]

function Figures({ you, friend }: { you: Friend; friend: Friend }) {
  return (
    <section className={controls.panel} aria-labelledby="figures">
      <h2 id="figures">All games</h2>
      <table className={styles.figures}>
        <thead>
          <tr>
            <td />
            <th scope="col">You</th>
            <th scope="col">{friend.name}</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(({ name, of, show }) => (
            <tr key={of}>
              <th scope="row">{name}</th>
              {[you, friend].map((person) => {
                const value = figure(of, person)
                return <td key={person.username}>{value === null ? '–' : show(value)}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Remove({ friend }: { friend: Friend }) {
  const [sure, setSure] = useState(false)
  const change = useFriendChange()
  const navigate = useNavigate()
  if (!sure) {
    return (
      <div>
        <button type="button" className={controls.button} onClick={() => setSure(true)}>
          Remove friend
        </button>
      </div>
    )
  }
  return (
    <section className={controls.panel}>
      <p>Remove {friend.name}? Neither of you will see the other's games and rooms any more.</p>
      <div className={styles.row}>
        <button
          type="button"
          className={controls.danger}
          disabled={change.isPending}
          onClick={() =>
            change.mutate({ remove: friend.username }, { onSuccess: () => navigate('/friends') })
          }
        >
          Yes, remove
        </button>
        <button
          type="button"
          className={controls.button}
          // biome-ignore lint/a11y/noAutofocus: the button that had the focus is gone
          autoFocus
          onClick={() => setSure(false)}
        >
          Keep
        </button>
      </div>
      <ErrorText error={change.error} />
    </section>
  )
}
