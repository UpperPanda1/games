/** Seats, the host and the door of a live room. The same for every game. */
const SECOND = 1000
const MINUTE = 60 * SECOND

export const MAX_PLAYERS = 8
export const MIN_PLAYERS = 2

const AWAY_AFTER = MINUTE
const NEW_HOST_AFTER = 30 * SECOND
export const LOBBY_SEAT_KEPT = 3 * MINUTE
/** Two for each removed player: their browser and their account. */
const MAX_REMOVED = 64

/** Someone's account, as the server knows it from their session. Never from the browser. */
export interface PlayerAccount {
  id: string
  username: string
}

export interface RoomPlayer {
  seat: number
  token: string
  name: string
  /** Null for a guest. */
  account: PlayerAccount | null
  connectedAt: number
  /** When the connection dropped, or null while connected. 0 means they left on purpose. */
  goneAt: number | null
}

/** The part of a room's state that is about people. */
export interface RoomPeople<P extends RoomPlayer = RoomPlayer> {
  players: P[]
  nextSeat: number
  /** Seat of the player in charge now, or null in an empty room. */
  host: number | null
  /** Seat of the first host, who gets the role back on return. */
  owner: number | null
  /** Nobody new gets in. */
  locked: boolean
  /** Tokens and account ids of players the host has removed. */
  removed: string[]
  /** When the last person disconnected, or null while anyone is here. */
  emptyAt: number | null
}

/** What every room understands, whatever is played in it. */
export type PeopleEvent =
  | { type: 'join'; token: string; name: string; account?: PlayerAccount | null }
  | { type: 'drop'; seat: number }
  | { type: 'leave'; seat: number }
  | { type: 'lock'; seat: number; locked: boolean }
  | { type: 'tick' }

export type PeopleProblem =
  | { kind: 'full' }
  | { kind: 'locked' }
  | { kind: 'removed' }
  | { kind: 'late' }
  | { kind: 'not-now' }

export const NOT_NOW: PeopleProblem = { kind: 'not-now' }
export const LATE: PeopleProblem = { kind: 'late' }

/** An empty room. Whoever comes first becomes its host. */
export const noPeople = (now: number): RoomPeople<never> => ({
  players: [],
  nextSeat: 0,
  host: null,
  owner: null,
  locked: false,
  removed: [],
  emptyAt: now,
})

interface Who {
  token: string
  account?: Pick<PlayerAccount, 'id'> | null
}

/** The account comes first, so that a player can go on with another device. */
function findPlayer<P extends RoomPlayer>(
  { players }: Pick<RoomPeople<P>, 'players'>,
  { token, account }: Who,
): P | undefined {
  const same = account && players.find((player) => player.account?.id === account.id)
  if (same) return same
  // Two people can share a browser. The seat of one account is not for another.
  return players.find((p) => p.token === token && (!account || !p.account))
}

export function seatFor(state: Pick<RoomPeople, 'players'>, who: Who): number | null {
  return findPlayer(state, who)?.seat ?? null
}

interface Rules<P extends RoomPlayer> {
  /** Whether someone without a seat fits in beside these. */
  fits(others: P[]): boolean
  /** Adds what the game wants to know about a new player. */
  make(player: RoomPlayer): P
}

/** Gives someone a seat, or their old one back. */
export function admit<P extends RoomPlayer>(
  state: RoomPeople<P>,
  { token, name, account = null }: Extract<PeopleEvent, { type: 'join' }>,
  now: number,
  { fits, make }: Rules<P>,
): PeopleProblem | null {
  if ([token, account?.id].some((id) => id !== undefined && state.removed.includes(id))) {
    return { kind: 'removed' }
  }
  const known = findPlayer(state, { token, account })
  if (!known && state.locked) return { kind: 'locked' }
  if (!fits(state.players.filter((player) => player !== known))) return { kind: 'full' }
  if (known) {
    if (known.goneAt !== null) known.connectedAt = now
    known.goneAt = null
    known.token = token
    known.account ??= account
    if (known.seat === state.owner) state.host = known.seat
  } else {
    const seat = state.nextSeat++
    const named = freeName(state, name)
    state.players.push(make({ seat, token, name: named, account, connectedAt: now, goneAt: null }))
    state.owner ??= seat
    state.host ??= seat
  }
  state.emptyAt = null
  return null
}

function freeName({ players }: RoomPeople, name: string): string {
  const taken = new Set(players.map((player) => player.name.toLowerCase()))
  let free = name
  for (let i = 2; taken.has(free.toLowerCase()); i++) free = `${name} ${i}`
  return free
}

/** The connection is gone. The seat waits. */
export function drop(state: RoomPeople, seat: number, now: number, goneAt = now): null {
  const player = state.players.find((p) => p.seat === seat)
  if (player && player.goneAt === null) {
    player.goneAt = goneAt
    if (connected(state).length === 0) state.emptyAt = now
  }
  return null
}

/** Someone said goodbye. */
export function leave(state: RoomPeople, seat: number, now: number): null {
  drop(state, seat, now, 0)
  const player = state.players.find((p) => p.seat === seat)
  if (player) player.goneAt = 0
  return null
}

/** Sends someone away for good. Only for the host, and never against themselves. */
export function remove(
  state: RoomPeople,
  { seat, who }: { seat: number; who: number },
): PeopleProblem | null {
  const player = state.players.find((p) => p.seat === who)
  if (seat !== state.host || who === seat || !player) return NOT_NOW
  state.players = state.players.filter((p) => p !== player)
  const { token, account } = player
  state.removed = [...state.removed, token, ...(account ? [account.id] : [])].slice(-MAX_REMOVED)
  if (state.owner === who) state.owner = seat
  return null
}

export function lock(
  state: RoomPeople,
  { seat, locked }: { seat: number; locked: boolean },
): PeopleProblem | null {
  if (seat !== state.host) return NOT_NOW
  state.locked = locked
  return null
}

/** Before a new game: whoever is away loses the seat, but not one whose line dropped just now. */
export function clearAway(state: RoomPeople, now: number): void {
  state.players = state.players.filter((player) => !isAway(player, now))
  if (!state.players.some((player) => player.seat === state.owner)) state.owner = state.host
}

/** Frees the seats of those who have been gone for three minutes, unless `stays` keeps them. */
export function clearSeats<P extends RoomPlayer>(
  state: RoomPeople<P>,
  now: number,
  stays: (player: P) => boolean = () => false,
): void {
  const kept = state.players.filter(
    (p) => p.goneAt === null || now < p.goneAt + LOBBY_SEAT_KEPT || stays(p),
  )
  if (kept.length === state.players.length) return
  state.players = kept
  if (kept.some((p) => p.seat === state.owner)) return
  // Whoever is in charge by now takes over, and not the next one who comes in.
  const host = kept.find((p) => p.seat === state.host)
  state.owner = host?.goneAt === null ? host.seat : null
}

/** Returns true when the role moved. The first host keeps the claim to it and gets it on return. */
export function replaceHost(state: RoomPeople, now: number, inLobby: boolean): boolean {
  const host = state.players.find((player) => player.seat === state.host)
  if (host && (host.goneAt === null || now < host.goneAt + hostKept(inLobby))) return false
  const longest = connected(state).sort((a, b) => a.connectedAt - b.connectedAt)[0]
  const next = longest?.seat ?? host?.seat ?? null
  if (next === state.host) return false
  state.host = next
  state.owner ??= next
  return true
}

const hostKept = (inLobby: boolean) => (inLobby ? LOBBY_SEAT_KEPT : NEW_HOST_AFTER)

/** When an empty room goes for good, or null while anyone is here. */
export function emptyUntil({ emptyAt, players }: RoomPeople, kept: number): number | null {
  if (emptyAt === null) return null
  // Nobody is coming back when all of them said goodbye.
  if (players.length > 0 && players.every((player) => player.goneAt === 0)) return emptyAt
  return emptyAt + kept
}

export function isAway({ goneAt }: RoomPlayer, now: number): boolean {
  return goneAt !== null && now >= goneAt + AWAY_AFTER
}

export function connected<P extends RoomPlayer>({ players }: RoomPeople<P>): P[] {
  return players.filter((player) => player.goneAt === null)
}

/** Every moment at which the absence of someone may change something. */
export function absences({ players, host }: RoomPeople, inLobby: boolean): number[] {
  return players.flatMap(({ seat, goneAt }) => {
    if (goneAt === null) return []
    const times = [goneAt + AWAY_AFTER, goneAt + LOBBY_SEAT_KEPT]
    return seat === host ? [...times, goneAt + hostKept(inLobby)] : times
  })
}

export const nextOf = (times: readonly number[], now: number): number | null => {
  const future = times.filter((time) => time > now)
  return future.length > 0 ? Math.min(...future) : null
}

export interface Presence {
  /** Ids of the accounts in the room. */
  accounts: string[]
  /** Everyone in it, guests too. */
  players: number
  locked: boolean
  playing: boolean
}

/**
 * What the friends of the people in a room may hear about it. Someone who dropped stays in it for
 * as long as the seat is waited for, since a phone often drops while its owner sends the link.
 */
export function presenceOf(
  state: RoomPeople,
  phase: 'closed' | 'lobby' | 'playing' | 'results',
  now: number,
): Presence {
  const kept = phase === 'lobby' ? LOBBY_SEAT_KEPT : AWAY_AFTER
  const there = state.players.filter((p) => p.goneAt === null || now < p.goneAt + kept)
  const gone = phase === 'closed'
  return {
    accounts: gone ? [] : there.flatMap(({ account }) => (account ? [account.id] : [])),
    players: gone ? 0 : there.length,
    locked: state.locked,
    playing: phase === 'playing',
  }
}
