import { type Circle, cleanUsername, type Friend, usernameProblem } from '@games/core'
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Leaderboard2048 } from '../2048/leaderboard.tsx'
import { GAME_2048, type Game, useGame } from '../app/games.ts'
import { useAccount } from '../lib/account.ts'
import { useCircle, useFriendChange } from '../lib/friends.ts'
import controls from '../ui/controls.module.css'
import { ErrorText } from '../ui/error-text.tsx'
import { Initial } from '../ui/initial.tsx'
import { FriendRooms } from './friend-rooms.tsx'
import styles from './friends.module.css'
import { Leaderboard } from './leaderboard.tsx'

export function FriendsPage() {
  const account = useAccount()
  const [params, setParams] = useSearchParams()
  const [news, setNews] = useState<{ text: string } | null>(null)
  const tell = (text: string) => setNews({ text })
  const add = cleanUsername(params.get('add') ?? '')
  // Anyone can make a link, so nothing but a username from it reaches the page.
  const invited = usernameProblem(add) ? '' : add
  if (!account || account.ended) return <SignedOut invited={invited} />
  return (
    <main className={styles.page}>
      <title>Friends</title>
      <div className={styles.head}>
        <div>
          <h1>Friends</h1>
          <p className={styles.muted}>
            You are <strong>{account.username}</strong>. Friends find you by that name.
          </p>
        </div>
        <CopyLink username={account.username} />
      </div>
      <News news={news} />
      {invited && invited !== account.username && (
        <Invited username={invited} tell={tell} onDone={() => setParams({}, { replace: true })} />
      )}
      <Everything tell={tell} />
    </main>
  )
}

type Tell = (text: string) => void

/** What came of the last button, which is often gone by now. So the focus moves here. */
function News({ news }: { news: { text: string } | null }) {
  const place = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (news) place.current?.focus()
  }, [news])
  return (
    <p ref={place} className={styles.news} role="status" tabIndex={-1}>
      {news?.text}
    </p>
  )
}

const ROOM_POINT = "Join a friend's live room with one tap"
/** What friends are good for, in each game. */
const POINTS: Record<Game['base'], readonly string[]> = {
  '': [
    'Compare everyone on one board: this week, averages, streaks, rooms',
    ROOM_POINT,
    'See how they did on a puzzle once you have finished it',
  ],
  '/2048': [
    'Compare everyone on one board: this week, best scores, highest tiles, averages',
    'The same friends in both games, added only once',
    `${ROOM_POINT}, for now with words`,
  ],
}

function SignedOut({ invited }: { invited: string }) {
  const { at, game } = useGame()
  const back = at(invited ? `/friends?add=${encodeURIComponent(invited)}` : '/friends')
  return (
    <main className={styles.page}>
      <title>Friends</title>
      <h1>Friends</h1>
      <section className={controls.panel} data-accent="right">
        <h2>{invited ? `${invited} wants to be friends` : 'Play with people you know'}</h2>
        <ul className={styles.points}>
          {POINTS[game.base].map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <Link className={controls.primary} to={at('/account')} state={{ back }}>
          Sign in or create an account
        </Link>
      </section>
    </main>
  )
}

/** The link brings someone here with this username filled in. */
function CopyLink({ username }: { username: string }) {
  const [copied, setCopied] = useState('')
  const { at } = useGame()
  const link = `${window.location.origin}${at('/friends')}?add=${encodeURIComponent(username)}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied('Copied')
    } catch {
      setCopied(link)
    }
  }
  return (
    <div className={styles.row}>
      <span role="status" className={styles.muted}>
        {copied}
      </span>
      <button type="button" className={controls.button} onClick={copy}>
        Copy my link
      </button>
    </div>
  )
}

function Invited({ username, tell, onDone }: { username: string; tell: Tell; onDone(): void }) {
  const change = useFriendChange()
  const add = () =>
    change.mutate(
      { add: username },
      {
        onSuccess: (circle) => {
          tell(outcome(circle, username))
          onDone()
        },
      },
    )
  return (
    <section className={controls.panel} data-accent="right" aria-labelledby="invited">
      <h2 id="invited">Add {username} as a friend?</h2>
      <div className={styles.row}>
        <button
          type="button"
          className={controls.primary}
          disabled={change.isPending}
          onClick={add}
        >
          Send request
        </button>
        <button type="button" className={controls.button} onClick={onDone}>
          Not now
        </button>
      </div>
      <ErrorText error={change.error} />
    </section>
  )
}

/** What adding someone came to: they may have asked before. */
function outcome({ friends }: Circle, username: string): string {
  const friend = friends.find((person) => person.username === username)
  return friend ? `${friend.name} is your friend now` : `Asked ${username}`
}

function Everything({ tell }: { tell: Tell }) {
  const { game } = useGame()
  const { data, error, refetch } = useCircle({ live: true })
  if (!data) {
    if (!error) return <p className={styles.muted}>Loading your friends</p>
    return (
      <section className={controls.panel}>
        <h2>Your friends did not load</h2>
        <p>{error.message}.</p>
        <button type="button" className={controls.button} onClick={() => refetch()}>
          Try again
        </button>
      </section>
    )
  }
  return (
    <>
      {error && (
        <p className={styles.muted} role="status">
          {error.message}. This is how it was last time.
        </p>
      )}
      <Requests circle={data} tell={tell} />
      <FriendRooms circle={data} />
      {data.friends.length > 0 &&
        (game === GAME_2048 ? <Leaderboard2048 /> : <Leaderboard circle={data} />)}
      <div className={styles.columns}>
        <List circle={data} tell={tell} />
        <div className={styles.column}>
          <Add />
          <Waiting circle={data} tell={tell} />
          <Declined circle={data} tell={tell} />
          <Privacy circle={data} />
        </div>
      </div>
    </>
  )
}

function Requests({ circle, tell }: { circle: Circle; tell: Tell }) {
  const change = useFriendChange()
  if (circle.asked.length === 0) return null
  return (
    <section className={controls.panel} data-accent="near" aria-labelledby="requests">
      <h2 id="requests">
        {circle.asked.length === 1 ? 'Someone wants' : `${circle.asked.length} people want`} to be
        friends
      </h2>
      <ul className={styles.list}>
        {circle.asked.map(({ username, name }) => (
          <li key={username}>
            <Initial name={name} />
            <Who name={name} username={username} />
            <span className={styles.row}>
              <button
                type="button"
                className={controls.primary}
                aria-label={`Accept ${username}`}
                disabled={change.isPending}
                onClick={() =>
                  change.mutate(
                    { add: username },
                    { onSuccess: (circle) => tell(outcome(circle, username)) },
                  )
                }
              >
                Accept
              </button>
              <button
                type="button"
                className={controls.button}
                aria-label={`Decline ${username}`}
                disabled={change.isPending}
                onClick={() =>
                  change.mutate(
                    { decline: username },
                    { onSuccess: () => tell(`Turned down ${username}`) },
                  )
                }
              >
                Decline
              </button>
            </span>
          </li>
        ))}
      </ul>
      <p className={styles.note}>
        Someone you decline is not told, and cannot ask again unless you let them.
      </p>
      <ErrorText error={change.error} />
    </section>
  )
}

function Who({ name, username }: { name: string; username: string }) {
  return (
    <span className={styles.who}>
      <strong>{name}</strong>
      {name !== username && <span className={styles.muted}>{username}</span>}
    </span>
  )
}

function List({ circle: { friends }, tell }: { circle: Circle; tell: Tell }) {
  return (
    <section className={controls.panel} aria-labelledby="friends">
      <h2 id="friends">{friends.length === 0 ? 'No friends yet' : `Friends, ${friends.length}`}</h2>
      {friends.length === 0 ? (
        <p className={styles.muted}>
          Add someone by username, or send them your link. A leaderboard then compares all of you.
        </p>
      ) : (
        <ul className={styles.list}>
          {friends
            .toSorted((a, b) => a.name.localeCompare(b.name))
            .map((friend) => (
              <Person key={friend.username} friend={friend} tell={tell} />
            ))}
        </ul>
      )}
    </section>
  )
}

/** A friend, who goes only after a second look. */
function Person({ friend: { name, username }, tell }: { friend: Friend; tell: Tell }) {
  const [step, setStep] = useState<'' | 'sure' | 'kept'>('')
  const change = useFriendChange()
  return (
    <li>
      <Initial name={name} />
      <Who name={name} username={username} />
      {step !== 'sure' ? (
        <button
          type="button"
          className={styles.quiet}
          aria-label={`Remove ${name}`}
          // biome-ignore lint/a11y/noAutofocus: the button that had the focus is gone
          autoFocus={step === 'kept'}
          onClick={() => setStep('sure')}
        >
          Remove
        </button>
      ) : (
        <div className={styles.sure}>
          <p className={styles.muted}>
            Remove {name}? Neither of you will see the other's games and rooms any more.
          </p>
          <div className={styles.row}>
            <button
              type="button"
              className={controls.danger}
              disabled={change.isPending}
              onClick={() =>
                change.mutate(
                  { remove: username },
                  { onSuccess: () => tell(`${name} is no longer your friend`) },
                )
              }
            >
              Yes, remove
            </button>
            <button
              type="button"
              className={controls.button}
              // biome-ignore lint/a11y/noAutofocus: the button that had the focus is gone
              autoFocus
              onClick={() => setStep('kept')}
            >
              Keep
            </button>
          </div>
          <ErrorText error={change.error} />
        </div>
      )}
    </li>
  )
}

function Add() {
  const [username, setUsername] = useState('')
  const [asked, setAsked] = useState('')
  const change = useFriendChange()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const wanted = username.trim().toLowerCase()
    if (change.isPending || !wanted) return
    setAsked('')
    change.mutate(
      { add: wanted },
      {
        onSuccess: (circle) => {
          setAsked(outcome(circle, wanted))
          setUsername('')
        },
      },
    )
  }
  return (
    <form className={`${controls.panel} ${styles.add}`} onSubmit={submit}>
      <label htmlFor="username">Add by username</label>
      <div className={styles.line}>
        <input
          id="username"
          className={controls.input}
          value={username}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
          enterKeyHint="send"
          onChange={(event) => setUsername(event.target.value)}
        />
        <button type="submit" className={controls.button} disabled={change.isPending}>
          Add
        </button>
      </div>
      <p role="status">{asked}</p>
      <ErrorText error={change.error} />
    </form>
  )
}

function Waiting({ circle: { waiting }, tell }: { circle: Circle; tell: Tell }) {
  return (
    <Undo
      title="Waiting for an answer"
      people={waiting}
      button="Take back"
      label={(username) => `Take back the request to ${username}`}
      done={(username) => tell(`Took back the request to ${username}`)}
    />
  )
}

function Declined({ circle: { declined }, tell }: { circle: Circle; tell: Tell }) {
  return (
    <Undo
      title="Turned down"
      people={declined}
      button="Let them ask"
      label={(username) => `Let ${username} ask again`}
      done={(username) => tell(`${username} can ask you again`)}
    />
  )
}

interface UndoProps {
  title: string
  people: readonly string[]
  button: string
  label(username: string): string
  done(username: string): void
}

/** People about whom only one thing can be done: forget what was decided. */
function Undo({ title, people, button, label, done }: UndoProps) {
  const change = useFriendChange()
  const id = useId()
  if (people.length === 0) return null
  return (
    <section className={controls.panel} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul className={styles.list}>
        {people.map((username) => (
          <li key={username}>
            <span className={styles.who}>{username}</span>
            <button
              type="button"
              className={controls.button}
              aria-label={label(username)}
              disabled={change.isPending}
              onClick={() =>
                change.mutate({ remove: username }, { onSuccess: () => done(username) })
              }
            >
              {button}
            </button>
          </li>
        ))}
      </ul>
      <ErrorText error={change.error} />
    </section>
  )
}

function Privacy({ circle: { showRooms } }: { circle: Circle }) {
  const change = useFriendChange()
  return (
    <div className={styles.privacy}>
      <label>
        <input
          type="checkbox"
          checked={showRooms}
          disabled={change.isPending}
          onChange={(event) => change.mutate({ showRooms: event.target.checked })}
        />
        Friends see the room I am in and can join
      </label>
      <ErrorText error={change.error} />
    </div>
  )
}
