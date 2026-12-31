import { DurableObject } from 'cloudflare:workers'
import {
  type ClientMessage,
  createRoom,
  isOver,
  nextAlarm,
  type PlayerAccount,
  type Presence,
  pickWords,
  presence,
  ROOM_PROTOCOL,
  type RoomConfig,
  type RoomEnd,
  type RoomEvent,
  type RoomProblem,
  type RoomState,
  type ServerMessage,
  seatFor,
  step,
  tally,
  viewFor,
} from '@games/core'
import type { AppEnv } from './env.ts'
import { readMessage } from './messages.ts'
import { randomBelow } from './random.ts'
import { savePresence, saveTally } from './room-presence.ts'
import { acceptedWords, wordPool } from './room-words.ts'

const STATE = 'state'
const CODE = 'code'
/** What the database was told last about who is here. */
const TOLD = 'told'
/** Set by the Worker, which knows the session. It removes what a browser sends under this name. */
export const ACCOUNT_HEADER = 'x-room-account'
/** Eight players, plus tabs that are being replaced or have not said hello yet. */
const MAX_SOCKETS = 32
/** Fast typing sends one guess every few seconds, so this only stops a script. */
const MAX_MESSAGES_PER_SECOND = 10
/** A tab pings every 20 seconds, or once a minute while hidden. */
const SILENT_AFTER = 150_000

/**
 * How often a room looks for such phones while nothing else is due. Without it, a lobby whose
 * players all vanished would stay for good.
 */
const LOOK_EVERY = 5 * 60_000

/** What the runtime keeps with each connection while the room sleeps. */
interface Attached {
  seat: number | null
  account: PlayerAccount | null
  second: number
  count: number
}

/**
 * One live room. This class only stores, sends and wakes up. The rules are in `core/room.ts`.
 * Nothing is kept in memory, because the object may sleep between any two messages. The one
 * exception is the queue for the database, which keeps the object awake until it is empty.
 */
export class Room extends DurableObject<AppEnv> {
  private queue: Promise<void> = Promise.resolve()
  /** The latest news for the database. An older one that still waits is not worth a write. */
  private news: Presence | null = null

  constructor(ctx: DurableObjectState, env: AppEnv) {
    super(ctx, env)
    // Answered without waking the room, so an open but quiet tab costs nothing.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  /** Returns false if the code is already taken. */
  async create(config: RoomConfig, code: string): Promise<boolean> {
    if (this.read()) return false
    this.ctx.storage.kv.put(CODE, code)
    const now = Date.now()
    await this.save(null, createRoom(config, now), now)
    return true
  }

  override async fetch(request: Request): Promise<Response> {
    const open = this.ctx.getWebSockets()
    if (open.length >= MAX_SOCKETS) {
      // Someone with a seat must always get back in, so a connection without one makes way.
      const idle = open.find((socket) => seatOf(socket) === null)
      if (!idle) return new Response('Too many connections', { status: 429 })
      idle.close(1013, 'crowded')
    }
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    const account: PlayerAccount | null = JSON.parse(request.headers.get(ACCOUNT_HEADER) ?? 'null')
    attach(server, { ...attached(server), account })
    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(socket: WebSocket, frame: string | ArrayBuffer): Promise<void> {
    if (isFlood(socket)) return socket.close(1008, 'too fast')
    const message = readMessage(frame)
    if (!message) return
    if (message.type === 'hello') return this.welcome(socket, message)
    const seat = seatOf(socket)
    if (seat === null) return

    switch (message.type) {
      case 'start':
        return this.start(socket, seat)
      case 'leave':
        end(socket, 'left')
        return this.apply({ type: 'leave', seat })
      case 'guess':
      case 'next':
      case 'lock':
      case 'remove':
        return this.apply({ ...message, seat }, socket)
      default:
        return message satisfies never
    }
  }

  override async webSocketClose(socket: WebSocket): Promise<void> {
    const seat = seatOf(socket)
    // A replaced tab has no seat any more, so closing it does not mark its player as gone.
    if (seat !== null) await this.apply({ type: 'drop', seat })
  }

  override async webSocketError(socket: WebSocket): Promise<void> {
    await this.webSocketClose(socket)
  }

  override async alarm(): Promise<void> {
    await this.dropSilent()
    await this.apply({ type: 'tick' })
  }

  /** Marks players as gone whose phone vanished without closing the connection. */
  private async dropSilent(): Promise<void> {
    for (const socket of this.ctx.getWebSockets()) {
      const seat = seatOf(socket)
      const heard = this.ctx.getWebSocketAutoResponseTimestamp(socket)
      if (seat === null || !heard || Date.now() - heard.getTime() < SILENT_AFTER) continue
      detach(socket)
      socket.close(1001, 'silent')
      await this.apply({ type: 'drop', seat })
    }
    // After a restart a connection can be missing without ever having closed.
    const open = new Set(this.ctx.getWebSockets().map(seatOf))
    for (const { seat, goneAt } of this.read()?.players ?? []) {
      if (goneAt === null && !open.has(seat)) await this.apply({ type: 'drop', seat })
    }
  }

  private async welcome(
    socket: WebSocket,
    { v, token, name }: Extract<ClientMessage, { type: 'hello' }>,
  ): Promise<void> {
    if (v !== ROOM_PROTOCOL) return end(socket, 'old')
    if (seatOf(socket) !== null) return
    const before = this.read()
    if (!before) return end(socket, 'gone')

    const now = Date.now()
    const { account } = attached(socket)
    const join = { type: 'join', token, name, account } as const
    const { state, problem } = step(before, join, now, acceptedWords)
    const seat = problem ? null : seatFor(state, { token, account })
    if (seat === null) end(socket, refusal(problem))
    else {
      for (const other of this.ctx.getWebSockets()) {
        if (other !== socket && seatOf(other) === seat) end(other, 'elsewhere')
      }
      attach(socket, { ...attached(socket), seat })
    }
    // A second tab of a connected player changes nothing in the room, but needs its first view.
    if (!(await this.save(before, state, now))) this.show(socket, state, now)
  }

  private async start(socket: WebSocket, seat: number): Promise<void> {
    const state = this.read()
    if (!state) return
    const { config, host, used } = state
    // Only the host's click is worth a database read.
    const pool = seat === host ? await wordPool(this.env.DB, config.words, Date.now()) : []
    const words = pickWords(pool, config.rounds, used, randomBelow)
    if (seat === host && words.length < config.rounds) {
      return send(socket, { type: 'refused', problem: { kind: 'no-words' } })
    }
    await this.apply({ type: 'start', seat, words }, socket)
  }

  /** Runs one event. A refusal goes to the sender alone, and everyone else hears nothing. */
  private async apply(event: RoomEvent, sender?: WebSocket): Promise<void> {
    const before = this.read()
    if (!before) return
    const now = Date.now()
    const { state, problem } = step(before, event, now, acceptedWords)
    if (problem && sender) send(sender, { type: 'refused', problem })
    const changed = await this.save(before, state, now)
    // A guess sent again gets the same answer again, and nobody else hears about it.
    if (!changed && !problem && sender) this.show(sender, state, now)
  }

  private read(): RoomState | undefined {
    const state = this.ctx.storage.kv.get<RoomState>(STATE)
    // A room that was open during a release has a state without the newer parts.
    return state && { ...state, locked: state.locked ?? false, removed: state.removed ?? [] }
  }

  /**
   * Stores first, then tells everyone, so a restart never forgets something a player saw.
   * An event that changed nothing costs no write. Returns whether anything changed.
   */
  private async save(before: RoomState | null, state: RoomState, now: number): Promise<boolean> {
    this.tell(before, state, now)
    if (state.phase.name === 'closed') {
      for (const socket of this.ctx.getWebSockets()) end(socket, 'gone')
      await this.ctx.storage.deleteAlarm()
      await this.ctx.storage.deleteAll()
      return true
    }
    const changed = JSON.stringify(before) !== JSON.stringify(state)
    if (changed) {
      this.ctx.storage.kv.put(STATE, state)
      for (const socket of this.ctx.getWebSockets()) this.show(socket, state, now)
    }
    const set = await this.ctx.storage.getAlarm()
    const next = nextAlarm(state, now)
    // One that is already set is early enough, so that not every message has to move it.
    const early = next === null && set !== null && set > now && set <= now + LOOK_EVERY
    if (!early && set !== next) await this.ctx.storage.setAlarm(next ?? now + LOOK_EVERY)
    return changed
  }

  /**
   * Tells the database what friends may know, if that has changed. The players do not wait for it,
   * and one write follows the other, so that the last one written is also the newest.
   */
  private tell(before: RoomState | null, state: RoomState, now: number): void {
    const { kv } = this.ctx.storage
    const code = kv.get<string>(CODE)
    const news = presence(state, now)
    // Null after a write that failed, when nobody knows what the database holds.
    const told = kv.get<Presence | null>(TOLD)
    // A room of guests is nobody's news.
    const quiet = news.accounts.length === 0 && told !== null && !told?.accounts.length
    if (code !== undefined && !quiet && JSON.stringify(told) !== JSON.stringify(news)) {
      kv.put(TOLD, news)
      this.news = news
      const write = async () => {
        if (this.news === news) await savePresence(this.env.DB, code, news)
      }
      // A closed room has no next change, so its last word gets a second try.
      const last = state.phase.name === 'closed'
      this.later(last ? () => write().catch(() => scheduler.wait(1000).then(write)) : write)
    }
    // At the end of the last round and not after its reveal, when the loser may have left.
    if (before?.phase.name === 'playing' && isOver(state)) {
      this.later(() => saveTally(this.env.DB, tally(state)))
    }
  }

  private later(write: () => Promise<void>): void {
    this.queue = this.queue.then(write).catch((error) => {
      // The game goes on. The next change writes everything again.
      console.error(error)
      if (this.read()) this.ctx.storage.kv.put(TOLD, null)
    })
    this.ctx.waitUntil(this.queue)
  }

  private show(socket: WebSocket, state: RoomState, now: number): void {
    const seat = seatOf(socket)
    if (seat === null) return
    if (!state.players.some((player) => player.seat === seat)) end(socket, 'removed')
    else send(socket, { type: 'view', ...viewFor(state, seat, now) })
  }
}

function attached(socket: WebSocket): Attached {
  return socket.deserializeAttachment() ?? { seat: null, account: null, second: 0, count: 0 }
}

function attach(socket: WebSocket, value: Attached): void {
  socket.serializeAttachment(value)
}

/** From here on this connection speaks for nobody, and closing it marks nobody as gone. */
function detach(socket: WebSocket): void {
  attach(socket, { ...attached(socket), seat: null })
}

function seatOf(socket: WebSocket): number | null {
  return attached(socket).seat
}

function refusal(problem: RoomProblem | null): RoomEnd {
  switch (problem?.kind) {
    case 'full':
    case 'locked':
    case 'removed':
      return problem.kind
    default:
      return 'gone'
  }
}

function isFlood(socket: WebSocket): boolean {
  const now = attached(socket)
  const second = Math.floor(Date.now() / 1000)
  const count = now.second === second ? now.count + 1 : 1
  attach(socket, { ...now, second, count })
  return count > MAX_MESSAGES_PER_SECOND
}

function send(socket: WebSocket, message: ServerMessage): void {
  try {
    socket.send(JSON.stringify(message))
  } catch {
    // The connection is already gone. Its close event marks the player as away.
  }
}

function end(socket: WebSocket, reason: RoomEnd): void {
  send(socket, { type: 'end', reason })
  detach(socket)
  socket.close(1000, reason)
}
