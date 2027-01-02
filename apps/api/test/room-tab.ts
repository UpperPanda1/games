import { exports } from 'cloudflare:workers'
import type { Browser } from './browser.ts'

export const ORIGIN = 'https://games.test'

export const request = (path: string, init: RequestInit = {}) =>
  exports.default.fetch(
    new Request(ORIGIN + path, { ...init, headers: { origin: ORIGIN, ...init.headers } }),
  )
/** Makes browser tabs, which keep every message and can wait for the next one that fits. */
export const tabs = <Server extends { type: string }, Client>(protocol: number) =>
  async function tab(
    code: string,
    name: string,
    token: string = crypto.randomUUID(),
    browser?: Browser,
    more: Record<string, string> = {},
  ) {
    const headers = { upgrade: 'websocket', ...(browser && { cookie: browser.cookie }), ...more }
    const response = await request(`/api/rooms/${code}/socket`, { headers })
    const socket = response.webSocket
    if (!socket) throw new Error(`No socket: ${response.status}`)
    const got: Server[] = []
    const waiting = new Set<() => void>()
    socket.accept()
    socket.addEventListener('message', ({ data }) => {
      got.push(JSON.parse(String(data)))
      for (const check of waiting) check()
    })
    const send = (message: Client | string) =>
      socket.send(typeof message === 'string' ? message : JSON.stringify(message))
    const until = <T>(find: (message: Server) => T | undefined, from = 0) =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`${name} got ${JSON.stringify(got)}`)),
          2000,
        )
        const check = () => {
          for (const message of got.slice(from)) {
            const found = find(message)
            if (found === undefined) continue
            clearTimeout(timer)
            waiting.delete(check)
            resolve(found)
            return
          }
        }
        waiting.add(check)
        check()
      })
    type View = Extract<Server, { type: 'view' }>
    const isView = (m: Server): m is View => m.type === 'view'
    /** The next view that fits. */
    const seen = (fits: (view: View) => boolean, from = 0) =>
      until((m) => (isView(m) && fits(m) ? m : undefined), from)
    const view = (phase: string, from = 0) =>
      seen((m) => (m as unknown as { phase: { name: string } }).phase.name === phase, from)
    const ended = () =>
      until((m) => (m.type === 'end' ? (m as unknown as { reason: string }).reason : undefined))
    send(JSON.stringify({ type: 'hello', v: protocol, token, name }))
    return { token, got, send, until, view, seen, ended, close: () => socket.close(1000, 'bye') }
  }
