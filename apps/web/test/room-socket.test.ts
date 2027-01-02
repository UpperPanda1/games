import type { ClientMessage, ServerMessage } from '@games/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openRoom, type RoomConnection } from '../src/room/room-socket.ts'

class FakeSocket extends EventTarget {
  static all: FakeSocket[] = []
  static get last() {
    const socket = FakeSocket.all.at(-1)
    if (!socket) throw new Error('No socket')
    return socket
  }
  readyState = 0
  sent: string[] = []
  constructor() {
    super()
    FakeSocket.all.push(this)
  }
  send(text: string) {
    this.sent.push(text)
  }
  close() {
    this.drop()
  }
  open() {
    this.readyState = 1
    this.dispatchEvent(new Event('open'))
  }
  drop() {
    if (this.readyState === 3) return
    this.readyState = 3
    this.dispatchEvent(new Event('close'))
  }
  receive(message: unknown) {
    const data = typeof message === 'string' ? message : JSON.stringify(message)
    this.dispatchEvent(new MessageEvent('message', { data }))
  }
}

describe('openRoom', () => {
  let connection: RoomConnection<ClientMessage>
  let messages: ServerMessage[]
  let states: string[]

  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.stubGlobal('WebSocket', Object.assign(FakeSocket, { OPEN: 1 }))
    FakeSocket.all = []
    messages = []
    states = []
    connection = openRoom<ServerMessage, ClientMessage>(
      'ws://games.test/x',
      { v: 2, token: 't', name: 'Ana' },
      {
        message: (message) => messages.push(message),
        state: (state) => states.push(state),
      },
    )
  })
  afterEach(() => {
    connection.close()
    vi.unstubAllGlobals()
  })

  it('says hello first, then passes messages on', () => {
    FakeSocket.last.open()
    expect(FakeSocket.last.sent.map((text) => JSON.parse(text))).toEqual([
      { type: 'hello', v: 2, token: 't', name: 'Ana' },
    ])
    FakeSocket.last.receive({ type: 'refused', problem: { kind: 'late' } })
    expect(messages).toEqual([{ type: 'refused', problem: { kind: 'late' } }])
    expect(states).toEqual(['open'])
  })

  it('waits 0.5, 1, 2, 4, then 8 seconds between tries', () => {
    FakeSocket.last.open()
    for (const wait of [500, 1000, 2000, 4000, 8000, 8000]) {
      const before = FakeSocket.all.length
      FakeSocket.last.drop()
      vi.advanceTimersByTime(wait - 1)
      expect(FakeSocket.all).toHaveLength(before)
      vi.advanceTimersByTime(1)
      expect(FakeSocket.all).toHaveLength(before + 1)
    }
    // Open is what the room has answered on. Before that nobody knows where the game stands.
    expect(states).toEqual(['lost'])
  })

  it('starts again at 0.5 seconds after the room has answered', () => {
    FakeSocket.last.drop()
    vi.advanceTimersByTime(500)
    FakeSocket.last.drop()
    vi.advanceTimersByTime(1000)
    FakeSocket.last.open()
    FakeSocket.last.receive({ type: 'view' })
    FakeSocket.last.drop()
    vi.advanceTimersByTime(500)
    expect(FakeSocket.all).toHaveLength(4)
  })

  it('notices a dead connection that never closed', () => {
    FakeSocket.last.open()
    FakeSocket.last.receive({ type: 'view' })
    vi.advanceTimersByTime(50_000)
    expect(FakeSocket.last.sent.at(-1)).toBe('ping')
    FakeSocket.last.receive('pong')
    vi.advanceTimersByTime(50_000)
    expect(FakeSocket.all).toHaveLength(1)
    vi.advanceTimersByTime(10_000)
    expect(states.at(-1)).toBe('lost')
  })

  it('notices soon that a new connection is never answered', () => {
    FakeSocket.last.open()
    vi.advanceTimersByTime(10_000)
    expect(states.at(-1)).toBe('lost')
  })

  it('leaves the radio of a phone alone while nothing happens', () => {
    FakeSocket.last.open()
    FakeSocket.last.receive({ type: 'view' })
    for (let i = 0; i < 600; i++) {
      vi.advanceTimersByTime(1000)
      if (FakeSocket.last.sent.at(-1) === 'ping') FakeSocket.last.receive('pong')
    }
    // The room takes a phone for gone after 150 seconds without a sign.
    const pings = FakeSocket.last.sent.filter((text) => text === 'ping')
    expect(pings).toHaveLength(12)
    expect(states).toEqual(['open'])
  })

  it('notices a dead connection soon when something was sent', () => {
    FakeSocket.last.open()
    FakeSocket.last.receive({ type: 'view' })
    // While the room talks there is no doubt.
    connection.send({ type: 'start' })
    expect(FakeSocket.last.sent.at(-1)).not.toBe('ping')
    vi.advanceTimersByTime(15_000)
    connection.send({ type: 'start' })
    expect(FakeSocket.last.sent.at(-1)).toBe('ping')
    // A second message must not put the answer off.
    vi.advanceTimersByTime(9000)
    connection.send({ type: 'start' })
    vi.advanceTimersByTime(1000)
    expect(states.at(-1)).toBe('lost')
  })

  it('does not come back after the room has ended it', () => {
    FakeSocket.last.open()
    FakeSocket.last.receive({ type: 'end', reason: 'elsewhere' })
    FakeSocket.last.drop()
    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.all).toHaveLength(1)
    expect(states).toEqual(['open'])
  })

  it('tries at once when the network or the tab comes back', () => {
    FakeSocket.last.open()
    FakeSocket.last.drop()
    window.dispatchEvent(new Event('online'))
    expect(FakeSocket.all).toHaveLength(2)
    vi.advanceTimersByTime(10_000)
    expect(FakeSocket.all).toHaveLength(2)
  })

  it('checks an open connection at once when the tab comes back', () => {
    FakeSocket.last.open()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(FakeSocket.last.sent.at(-1)).toBe('ping')
    vi.advanceTimersByTime(3000)
    expect(states.at(-1)).toBe('lost')
  })

  it('stops for good when closed', () => {
    FakeSocket.last.open()
    connection.close()
    vi.advanceTimersByTime(60_000)
    window.dispatchEvent(new Event('online'))
    expect(FakeSocket.all).toHaveLength(1)
  })
})
