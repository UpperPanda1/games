import type { RoomEnd } from '@games/core'
import { useEffect, useRef, useState } from 'react'
import { playerToken } from './player.ts'
import { openRoom, type RoomConnection } from './room-socket.ts'

export interface LiveRoom<View, Message> {
  view: View | null
  /** Milliseconds to add to this device's clock to get the server's. */
  offset: number
  lost: boolean
  ended: RoomEnd | null
  send(message: Message): boolean
}

type Answer<View, Problem> =
  | ({ type: 'view' } & View)
  | { type: 'refused'; problem: Problem }
  | { type: 'end'; reason: RoomEnd }

/** The connection to a room of any game. `v` is the protocol of that game. */
export function useRoom<View extends { now: number }, Message, Problem>(
  code: string,
  name: string,
  v: number,
  onRefused: (problem: Problem) => void,
): LiveRoom<View, Message> {
  const [view, setView] = useState<View | null>(null)
  const [offset, setOffset] = useState(0)
  const [lost, setLost] = useState(false)
  const [ended, setEnded] = useState<RoomEnd | null>(null)
  const connection = useRef<RoomConnection<Message> | null>(null)
  const refused = useRef(onRefused)
  useEffect(() => {
    refused.current = onRefused
  })

  useEffect(() => {
    const url = `${window.location.origin.replace(/^http/, 'ws')}/api/rooms/${code}/socket`
    const opened = openRoom<Answer<View, Problem>, Message>(
      url,
      { v, token: playerToken(), name },
      {
        message(message) {
          switch (message.type) {
            case 'view':
              setView(message)
              setOffset(message.now - Date.now())
              break
            case 'refused':
              refused.current(message.problem)
              break
            case 'end':
              setEnded(message.reason)
              break
            default:
              message satisfies never
          }
        },
        state: (state) => setLost(state === 'lost'),
      },
    )
    connection.current = opened
    return () => opened.close()
  }, [code, name, v])

  return {
    view,
    offset,
    lost,
    ended,
    send: (message) => connection.current?.send(message) ?? false,
  }
}
