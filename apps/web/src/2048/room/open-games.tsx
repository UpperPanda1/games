import type { Circle } from '@games/core'
import { Link } from 'react-router'
import friends from '../../friends/friends.module.css'
import { useAccount } from '../../lib/account.ts'
import { openRooms } from '../../lib/open-rooms.ts'
import { roomPath } from '../../room/code.ts'
import controls from '../../ui/controls.module.css'
import { configText } from './words.ts'

const joined = new Intl.ListFormat('en')

/** Games without a clock that wait for the player, or nothing. */
export function OpenGames({ circle }: { circle: Circle | undefined }) {
  const account = useAccount()
  const games = account
    ? (circle?.open ?? []).map(({ code, config, players, decided, names }) => ({
        code,
        text: configText(config),
        note: [
          decided && 'Over',
          names.length > 0 ? `with ${joined.format(names)}` : `${players} players`,
        ]
          .filter(Boolean)
          .join(', '),
        decided,
      }))
    : openRooms().map(({ code, text }) => ({ code, text, note: `Room ${code}`, decided: false }))
  if (games.length === 0) return null
  return (
    <section className={controls.panel} data-accent="right" aria-labelledby="open-games">
      <h2 id="open-games">Your open games</h2>
      <ul className={friends.list}>
        {games.map(({ code, text, note, decided }) => (
          <li key={code}>
            <span className={friends.who}>
              <strong>{text}</strong>
              <span className={friends.muted}>{note}</span>
            </span>
            <Link
              className={decided ? controls.button : controls.primary}
              to={roomPath(code)}
              aria-label={`${decided ? 'See the results' : 'Go on'}, room ${code}`}
            >
              {decided ? 'Results' : 'Go on'}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
