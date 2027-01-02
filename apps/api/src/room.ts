import {
  type ClientMessage,
  createRoom,
  isOver,
  nextAlarm,
  type PeopleEvent,
  pickWords,
  presence,
  ROOM_PROTOCOL,
  type RoomConfig,
  type RoomEvent,
  type RoomState,
  step,
  tally,
  viewFor,
} from '@games/core'
import { LiveRoom, send } from './live-room.ts'
import { readMessage } from './messages.ts'
import { randomBelow } from './random.ts'
import { saveTally } from './room-presence.ts'
import { acceptedWords, wordPool } from './room-words.ts'

type Message = Exclude<ClientMessage, { type: 'hello' }>

/** One live room of the word game. The rules are in `core/room.ts`. */
export class Room extends LiveRoom<RoomConfig, RoomState, RoomEvent, Message> {
  protected readonly protocol = ROOM_PROTOCOL
  protected readonly make = createRoom
  protected readonly view = viewFor
  protected readonly nextAlarm = nextAlarm
  protected readonly presence = presence
  protected readonly parse = readMessage

  protected step(before: RoomState, event: RoomEvent | PeopleEvent, now: number) {
    return step(before, event, now, acceptedWords)
  }

  protected async hear(socket: WebSocket, seat: number, message: Message): Promise<void> {
    switch (message.type) {
      case 'start':
        return this.start(socket, seat)
      case 'leave':
        return this.goodbye(socket, seat)
      case 'guess':
      case 'next':
      case 'lock':
      case 'remove':
        return this.apply({ ...message, seat }, socket)
      default:
        return message satisfies never
    }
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

  protected override read(): RoomState | undefined {
    const state = super.read()
    // A room that was open during a release has a state without the newer parts.
    return state && { ...state, locked: state.locked ?? false, removed: state.removed ?? [] }
  }

  protected report(before: RoomState | null, state: RoomState): void {
    // At the end of the last round and not after its reveal, when the loser may have left.
    if (before?.phase.name === 'playing' && isOver(state)) {
      this.later(() => saveTally(this.env.DB, tally(state)))
    }
  }
}
