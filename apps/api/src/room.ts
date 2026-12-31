import { DurableObject } from 'cloudflare:workers'
import {
  type ClientMessage,
  createRoom,
  nextAlarm,
  pickWords,
  ROOM_PROTOCOL,
  type RoomConfig,
  type RoomEnd,
  type RoomEvent,
  type RoomState,
  type ServerMessage,
  step,
  tokenSeat,
  viewFor,
} from '@games/core'
import type { AppEnv } from './env.ts'
import { readMessage } from './messages.ts'
import { randomBelow } from './random.ts'
import { acceptedWords, wordPool } from './room-words.ts'

const STATE = 'state'
/** Eight players, plus tabs that are being replaced or have not said hello yet. */
const MAX_SOCKETS = 32

/**
 * One live room. This class only stores, sends and wakes up. The rules are in `core/room.ts`.
 * Nothing is kept in memory, because the object may sleep between any two messages.
 */
export class Room extends DurableObject<AppEnv> {
  constructor(ctx: DurableObjectState, env: AppEnv) {
    super(ctx, env)
    // Answered without waking the room, so an open but quiet tab costs nothing.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  /** Returns false if the code is already taken. */
  async create(config: RoomConfig): Promise<boolean> {
    if (this.read()) return false
    const now = Date.now()
    await this.save(createRoom(config, now), now)
    return true
  }

  override async fetch(): Promise<Response> {
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) {
      return new Response('Too many connections', { status: 429 })
    }
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(socket: WebSocket, frame: string | ArrayBuffer): Promise<void> {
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
    await this.apply({ type: 'tick' })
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
    const { state, problem } = step(before, { type: 'join', token, name }, now, acceptedWords)
    const seat = tokenSeat(state, token)
    if (seat === null) end(socket, problem?.kind === 'full' ? 'full' : 'gone')
    else {
      for (const other of this.ctx.getWebSockets()) {
        if (other !== socket && seatOf(other) === seat) end(other, 'elsewhere')
      }
      socket.serializeAttachment({ seat })
    }
    await this.save(state, now)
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
    if (problem && state.phase.name === before.phase.name) return
    await this.save(state, now)
  }

  private read(): RoomState | undefined {
    return this.ctx.storage.kv.get<RoomState>(STATE)
  }

  /** Stores first, then tells everyone, so a restart never forgets something a player saw. */
  private async save(state: RoomState, now: number): Promise<void> {
    if (state.phase.name === 'closed') {
      for (const socket of this.ctx.getWebSockets()) end(socket, 'gone')
      await this.ctx.storage.deleteAlarm()
      await this.ctx.storage.deleteAll()
      return
    }
    this.ctx.storage.kv.put(STATE, state)
    for (const socket of this.ctx.getWebSockets()) {
      const seat = seatOf(socket)
      if (seat !== null) send(socket, { type: 'view', ...viewFor(state, seat, now) })
    }
    const next = nextAlarm(state, now)
    if (next === (await this.ctx.storage.getAlarm())) return
    if (next === null) await this.ctx.storage.deleteAlarm()
    else await this.ctx.storage.setAlarm(next)
  }
}

function seatOf(socket: WebSocket): number | null {
  const attached: { seat: number } | null = socket.deserializeAttachment()
  return attached?.seat ?? null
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
  socket.serializeAttachment(null)
  socket.close(1000, reason)
}
