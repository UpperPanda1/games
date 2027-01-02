import { type Circle, type FriendRoom, MAX_PEOPLE_2048, MAX_PLAYERS } from '@games/core'
import { Link } from 'react-router'
import { roomPath } from '../room/code.ts'
import controls from '../ui/controls.module.css'
import { Initial } from '../ui/initial.tsx'
import styles from './friends.module.css'

const joined = new Intl.ListFormat('en')

/** Live rooms with friends in them, or nothing. */
export function FriendRooms({ circle }: { circle: Circle | undefined }) {
  if (!circle || circle.rooms.length === 0) return null
  const nameOf = (username: string) =>
    circle.friends.find((friend) => friend.username === username)?.name ?? username
  return (
    <section className={controls.panel} data-accent="right" aria-labelledby="live">
      <h2 id="live">Playing now</h2>
      <ul className={styles.list}>
        {circle.rooms.map((room) => {
          const names = room.friends.map(nameOf)
          return (
            <li key={`${room.code} ${room.friends}`}>
              <Initial name={names[0] ?? ''} />
              <span className={styles.who}>
                <strong>{joined.format(names)}</strong>
                <span className={styles.muted}>
                  {room.game === '2048' ? '2048' : 'Words'},{' '}
                  {room.playing ? 'in a game' : 'in the lobby'}, {room.players}{' '}
                  {room.players === 1 ? 'person' : 'people'}
                </span>
              </span>
              <Way room={room} names={joined.format(names)} />
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Way({ room: { code, game, players }, names }: { room: FriendRoom; names: string }) {
  if (code === null) return <span className={styles.muted}>Locked</span>
  if (players >= (game === '2048' ? MAX_PEOPLE_2048 : MAX_PLAYERS))
    return <span className={styles.muted}>Full</span>
  return (
    <Link className={controls.primary} to={roomPath(code)} aria-label={`Join ${names}`}>
      Join
    </Link>
  )
}
