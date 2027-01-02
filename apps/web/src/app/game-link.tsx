import { Link, type LinkProps } from 'react-router'
import { useGame } from './games.ts'

/** A link to a page that every game has. It stays in the game of the page it stands on. */
export function GameLink({ to, ...props }: LinkProps & { to: string }) {
  return <Link to={useGame().at(to)} {...props} />
}
