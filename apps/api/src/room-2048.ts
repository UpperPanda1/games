import {
  type ClientMessage2048,
  createRoom2048,
  idsFor,
  newGameId,
  nextAlarm2048,
  openGame2048,
  presence2048,
  ROOM_PROTOCOL_2048,
  type RoomConfig2048,
  type RoomEvent2048,
  type RoomState2048,
  step2048,
  tally2048,
  viewFor2048,
} from '@games/core'
import { end, LiveRoom, seatOf } from './live-room.ts'
import { readMessage2048 } from './messages.ts'
import { saveOpenGame, saveTally2048 } from './open-2048.ts'
import { randomBelow } from './random.ts'

type Message = Exclude<ClientMessage2048, { type: 'hello' }>

/** What the database was told last about who can come back to this game. */
const OPEN = 'open'

/** One live room of 2048. The rules are in `core/2048/room.ts`. */
export class Room2048 extends LiveRoom<RoomConfig2048, RoomState2048, RoomEvent2048, Message> {
  protected readonly protocol = ROOM_PROTOCOL_2048
  protected readonly make = createRoom2048
  protected readonly step = step2048
  protected readonly view = viewFor2048
  protected readonly nextAlarm = nextAlarm2048
  protected readonly presence = presence2048
  protected readonly parse = readMessage2048

  protected async hear(socket: WebSocket, seat: number, message: Message): Promise<void> {
    switch (message.type) {
      case 'start': {
        const { config } = this.read() ?? {}
        if (!config) return
        const ids = Array.from({ length: idsFor(config) }, () => newGameId(randomBelow))
        return this.apply({ type: 'start', seat, ids }, socket)
      }
      case 'leave':
        return this.goodbye(socket, seat)
      case 'moves':
      case 'watch':
      case 'next':
      case 'end':
      case 'lock':
      case 'remove':
        return this.apply({ ...message, seat }, socket)
      default:
        return message satisfies never
    }
  }

  /** Someone has deleted their account. Called by the Worker. */
  async forget(account: string): Promise<void> {
    const seat = this.read()?.players.find((player) => player.account?.id === account)?.seat
    if (seat === undefined) return
    for (const socket of this.ctx.getWebSockets()) {
      if (seatOf(socket) === seat) end(socket, 'left')
    }
    await this.apply({ type: 'forget', account })
  }

  protected report(before: RoomState2048 | null, state: RoomState2048): void {
    const open = openGame2048(state)
    const told = this.ctx.storage.kv.get(OPEN)
    // Nothing to say about a game that never was worth telling.
    if (open || told !== undefined) {
      this.announce(OPEN, open, saveOpenGame, state.emptyAt !== null)
    }
    const rows = before ? tally2048(before, state) : []
    if (rows.length > 0) this.later(() => saveTally2048(this.env.DB, rows))
  }
}
