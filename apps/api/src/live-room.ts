import { DurableObject } from 'cloudflare:workers'
import {
  type PeopleEvent,
  type PlayerAccount,
  type Presence,
  type RoomEnd,
  type RoomPeople,
  seatFor,
} from '@games/core'
import type { AppEnv } from './env.ts'
import { savePresence } from './room-presence.ts'

const STATE = 'state'
const CODE = 'code'
/** What the database was told last about who is here. */
const TOLD = 'told'
/** Stands for news whose write failed, when nobody knows what the database holds. */
const FAILED = 'failed'
/** Set by the Worker, which knows the session. It removes what a browser sends under this name. */
export const ACCOUNT_HEADER = 'x-room-account'
/** Everyone in the room, plus tabs that are being replaced or have not said hello yet. */
const MAX_SOCKETS = 32
/** Nobody types or swipes more messages than this, so it only stops a script. */
const MAX_MESSAGES_PER_SECOND = 10
/** A tab pings every 50 seconds, or once a minute while hidden. */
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

interface Hello {
  type: 'hello'
  v: number
  token: string
  name: string
}

interface State extends RoomPeople {
  phase: { name: string }
}

type Problem = { kind: string }

/**
 * A live room of any game. It only stores, sends and wakes up. The rules of each game are in
 * `core`, and its class says which they are. Nothing is kept in memory, because the object may
 * sleep between any two messages. The one exception is the queue for the database, which keeps
 * the object awake until it is empty.
 */
export abstract class LiveRoom<
  Config,
  S extends State,
  Event,
  Message extends { type: string },
> extends DurableObject<AppEnv> {
  private queue: Promise<void> = Promise.resolve()
  /** The latest news for the database. An older one that still waits is not worth a write. */
  private readonly latest = new Map<string, unknown>()

  /** Tells an old tab from a new one. */
  protected abstract readonly protocol: number
  protected abstract make(config: Config, now: number): S
  protected abstract step(
    before: S,
    event: Event | PeopleEvent,
    now: number,
  ): { state: S; problem: Problem | null }
  protected abstract view(state: S, seat: number, now: number): object
  protected abstract nextAlarm(state: S, now: number): number | null
  protected abstract presence(state: S, now: number): Presence
  /** The message in a frame, or null for anything a real tab would not send. */
  protected abstract parse(frame: string | ArrayBuffer): Message | Hello | null
  /** A message of someone who sits in the room. */
  protected abstract hear(socket: WebSocket, seat: number, message: Message): Promise<void>
  /** What else the database should know after a change. */
  protected abstract report(before: S | null, state: S): void

  constructor(ctx: DurableObjectState, env: AppEnv) {
    super(ctx, env)
    // Answered without waking the room, so an open but quiet tab costs nothing.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  /** Returns false if the code is already taken. */
  async create(config: Config, code: string): Promise<boolean> {
    if (this.read()) return false
    this.ctx.storage.kv.put(CODE, code)
    const now = Date.now()
    await this.save(null, this.make(config, now), now)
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
    const message = this.parse(frame)
    if (!message) return
    if (isHello(message)) return this.welcome(socket, message)
    const seat = seatOf(socket)
    if (seat !== null) await this.hear(socket, seat, message)
  }

  /** Someone said goodbye. */
  protected goodbye(socket: WebSocket, seat: number): Promise<void> {
    end(socket, 'left')
    return this.apply({ type: 'leave', seat })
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
      const pinged = this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0
      // Someone can vanish before the first ping, and a message is as good a sign as one.
      const heard = Math.max(pinged, attached(socket).second * 1000)
      if (seat === null || Date.now() - heard < SILENT_AFTER) continue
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

  private async welcome(socket: WebSocket, { v, token, name }: Hello): Promise<void> {
    if (v !== this.protocol) return end(socket, 'old')
    if (seatOf(socket) !== null) return
    const before = this.read()
    if (!before) return end(socket, 'gone')

    const now = Date.now()
    const { account } = attached(socket)
    const join = { type: 'join', token, name, account } as const
    const { state, problem } = this.step(before, join, now)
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

  /** Runs one event. A refusal goes to the sender alone, and everyone else hears nothing. */
  protected async apply(event: Event | PeopleEvent, sender?: WebSocket): Promise<void> {
    const before = this.read()
    if (!before) return
    const now = Date.now()
    const { state, problem } = this.step(before, event, now)
    if (problem && sender) send(sender, { type: 'refused', problem })
    const changed = await this.save(before, state, now)
    // A guess sent again gets the same answer again, and nobody else hears about it.
    if (!changed && !problem && sender) this.show(sender, state, now)
  }

  protected read(): S | undefined {
    return this.ctx.storage.kv.get<S>(STATE)
  }

  /**
   * Stores first, then tells everyone, so a restart never forgets something a player saw.
   * An event that changed nothing costs no write. Returns whether anything changed.
   */
  private async save(before: S | null, state: S, now: number): Promise<boolean> {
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
    await this.wakeLater(state, now)
    return changed
  }

  /** Sets the alarm for the next thing that is due, or for a look at silent phones before that. */
  private async wakeLater(state: S, now: number): Promise<void> {
    const due = this.nextAlarm(state, now)
    const look = now + LOOK_EVERY
    const set = await this.ctx.storage.getAlarm()
    const someone = this.ctx.getWebSockets().some((socket) => seatOf(socket) !== null)
    if (due !== null && (due <= look || !someone)) {
      if (set !== due) await this.ctx.storage.setAlarm(due)
      return
    }
    // One that is already set is early enough, so that not every message has to move it.
    if (set === null || set <= now || set > look) await this.ctx.storage.setAlarm(look)
  }

  /** Tells the database what friends may know, and whatever else the game has to report. */
  private tell(before: S | null, state: S, now: number): void {
    const news = this.presence(state, now)
    const told = this.ctx.storage.kv.get<Presence | typeof FAILED>(TOLD)
    // A room of guests is nobody's news.
    const quiet = news.accounts.length === 0 && told !== FAILED && !told?.accounts.length
    if (!quiet) this.announce(TOLD, news, savePresence, state.phase.name === 'closed')
    this.report(before, state)
  }

  /**
   * Writes news to the database if they are new. The players do not wait for it, and one write
   * follows the other, so that the last one written is also the newest.
   */
  protected announce<T>(
    key: string,
    news: T,
    write: (db: D1Database, code: string, news: T) => Promise<void>,
    /** Whether the next change may be far away or never come. Then a failure gets a second try. */
    last: boolean,
  ): void {
    const { kv } = this.ctx.storage
    const code = kv.get<string>(CODE)
    if (code === undefined || JSON.stringify(kv.get(key)) === JSON.stringify(news)) return
    kv.put(key, news)
    this.latest.set(key, news)
    const send = async () => {
      if (this.latest.get(key) === news) await write(this.env.DB, code, news)
    }
    this.later(last ? () => send().catch(() => scheduler.wait(1000).then(send)) : send, () => {
      // The next change writes everything again.
      if (this.read()) kv.put(key, FAILED)
    })
  }

  protected later(write: () => Promise<void>, failed = () => {}): void {
    this.queue = this.queue.then(write).catch((error) => {
      // The game goes on.
      console.error(error)
      failed()
    })
    this.ctx.waitUntil(this.queue)
  }

  private show(socket: WebSocket, state: S, now: number): void {
    const seat = seatOf(socket)
    if (seat === null) return
    if (!state.players.some((player) => player.seat === seat)) end(socket, 'removed')
    else send(socket, { type: 'view', ...this.view(state, seat, now) })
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

const isHello = (message: { type: string }): message is Hello => message.type === 'hello'

export function seatOf(socket: WebSocket): number | null {
  return attached(socket).seat
}

function refusal(problem: Problem | null): RoomEnd {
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

export function send(socket: WebSocket, message: object): void {
  try {
    socket.send(JSON.stringify(message))
  } catch {
    // The connection is already gone. Its close event marks the player as away.
  }
}

export function end(socket: WebSocket, reason: RoomEnd): void {
  send(socket, { type: 'end', reason })
  detach(socket)
  socket.close(1000, reason)
}
