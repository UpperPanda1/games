import type { ClientMessage, RoomEnd, RoomProblem, RoomView } from '@games/core'
import { useEffect, useRef, useState } from 'react'
import { playerToken } from './player.ts'
import { openRoom, type RoomConnection } from './room-socket.ts'

export interface LiveRoom {
  view: RoomView | null
  /** Milliseconds to add to this device's clock to get the server's. */
  offset: number
  lost: boolean
  ended: RoomEnd | null
  send(message: ClientMessage): boolean
}

export function useRoom(
  code: string,
  name: string,
  onRefused: (problem: RoomProblem) => void,
): LiveRoom {
  const [view, setView] = useState<RoomView | null>(null)
  const [offset, setOffset] = useState(0)
  const [lost, setLost] = useState(false)
  const [ended, setEnded] = useState<RoomEnd | null>(null)
  const connection = useRef<RoomConnection | null>(null)
  const refused = useRef(onRefused)
  useEffect(() => {
    refused.current = onRefused
  })

  useEffect(() => {
    const url = `${window.location.origin.replace(/^http/, 'ws')}/api/rooms/${code}/socket`
    const opened = openRoom(
      url,
      { token: playerToken(), name },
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
  }, [code, name])

  return {
    view,
    offset,
    lost,
    ended,
    send: (message) => connection.current?.send(message) ?? false,
  }
}
