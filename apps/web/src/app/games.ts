import { useLocation } from 'react-router'
import { SITE_NAME } from '../site.ts'

export interface Section {
  name: string
  /** Inside the game. See `at`. */
  to: string
  /** Addresses that belong to it. */
  own: RegExp
}

/** One game with its part of the site. The address alone says which one is open. */
export interface Game {
  name: string
  /** Stands in front of every address of the game. */
  base: '' | '/2048'
  /** The parts of the game, in the order of the bar and the menu. */
  sections: readonly Section[]
  /** Addresses of a game in play, which can need the whole window. */
  playing: RegExp
  /** Those of them that are worth coming back to. A room that was left is not. */
  lasting: RegExp
}

const FRIENDS: Section = { name: 'Friends', to: '/friends', own: /^\/friends/ }
const STATS: Section = { name: 'Stats', to: '/stats', own: /^\/stats$/ }

export const WORDS: Game = {
  name: SITE_NAME,
  base: '',
  sections: [
    { name: 'Play', to: '/', own: /^\/(play\/|$)/ },
    { name: 'Archive', to: '/archive', own: /^\/archive$/ },
    { name: 'Rooms', to: '/rooms', own: /^\/(rooms$|r\/)/ },
    FRIENDS,
    STATS,
  ],
  playing: /^\/(play|r)\//,
  lasting: /^\/play\//,
}

export const GAME_2048: Game = {
  name: '2048',
  base: '/2048',
  // Rooms of 2048 would be one more line here.
  sections: [{ name: 'Play', to: '/', own: /^\/$/ }, FRIENDS, STATS],
  playing: /^\/$/,
  lasting: /^\/$/,
}

export const GAMES = [WORDS, GAME_2048]

export const gameAt = (pathname: string): Game =>
  /^\/2048(\/|$)/.test(pathname) ? GAME_2048 : WORDS

/** The full address of a page of a game. */
export const at = ({ base }: Game, path: string): string =>
  base !== '' && path === '/' ? base : base + path

/** The part of an address after the game. */
export const inside = ({ base }: Game, pathname: string): string =>
  pathname.slice(base.length) || '/'

/** The game of this page, and the way to other pages in it. Links in shared pages need it. */
export function useGame() {
  const { pathname } = useLocation()
  const game = gameAt(pathname)
  return { game, path: inside(game, pathname), at: (path: string) => at(game, path) }
}

/** Pages that every game has. */
const SHARED = /^\/(friends|stats|settings|account|about|privacy)$/

/** Where each game was played last, as long as this tab is open. */
const lastPlayed = new Map<Game, string>()

export function notePlayed(pathname: string): void {
  const game = gameAt(pathname)
  if (game.lasting.test(inside(game, pathname))) lastPlayed.set(game, pathname)
}

/** Where a switch to another game leads: to the same kind of page, or on with the game. */
export function switchTo(game: Game, pathname: string): string {
  const path = inside(gameAt(pathname), pathname)
  return SHARED.test(path) ? at(game, path) : (lastPlayed.get(game) ?? at(game, '/'))
}
