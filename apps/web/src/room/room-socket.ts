export interface RoomConnection<Out> {
  /** Returns false when there is no connection, so that the caller can keep what was typed. */
  send(message: Out): boolean
  close(): void
}

interface Handlers<In> {
  message(message: In): void
  state(state: 'open' | 'lost'): void
}

const WAITS = [500, 1000, 2000, 4000, 8000]
/**
 * A phone keeps its radio on for some ten seconds after each of these. The room takes someone for
 * gone after 150 seconds of silence, so two can get lost on the way.
 */
const PING_EVERY = 50_000
/** After this long without a word from the room, a message of one's own also asks for a sign. */
const QUIET = 10_000
const PONG_WITHIN = 10_000
/** After a pause the connection is often dead, and the round is still running. */
const PONG_WITHIN_ON_RETURN = 3000

/**
 * A connection to one room that keeps coming back until the room ends it or `close` is called.
 * The first answer to every hello is the full state, so nothing has to be replayed.
 */
export function openRoom<In extends { type: string }, Out>(
  url: string,
  who: { v: number; token: string; name: string },
  on: Handlers<In>,
): RoomConnection<Out> {
  let socket: WebSocket
  let tries = 0
  let state: 'open' | 'lost' | null = null
  let finished = false
  let retry: ReturnType<typeof setTimeout> | undefined
  let beat: ReturnType<typeof setInterval> | undefined
  let silence: ReturnType<typeof setTimeout> | undefined
  let check: (within: number) => void = () => {}
  let heardAt = 0

  const setState = (next: 'open' | 'lost') => {
    if (state !== next) on.state(next)
    state = next
  }

  const stopTimers = () => {
    clearTimeout(retry)
    clearInterval(beat)
    clearTimeout(silence)
    retry = undefined
    silence = undefined
  }

  const connect = () => {
    stopTimers()
    const mine = new WebSocket(url)
    socket = mine

    mine.addEventListener('open', () => {
      mine.send(JSON.stringify({ type: 'hello', ...who }))
      silence = setTimeout(lost, PONG_WITHIN)
      check = (within) => {
        clearTimeout(silence)
        mine.send('ping')
        silence = setTimeout(lost, within)
      }
      beat = setInterval(() => check(PONG_WITHIN), PING_EVERY)
    })
    mine.addEventListener('message', ({ data }) => {
      clearTimeout(silence)
      silence = undefined
      heardAt = Date.now()
      if (data === 'pong') return
      const message: In = JSON.parse(data)
      tries = 0
      // Not before, because only the first answer says where the game stands.
      setState('open')
      if (message.type === 'end') stop()
      on.message(message)
    })
    const lost = () => {
      if (finished || socket !== mine || retry !== undefined) return
      stopTimers()
      setState('lost')
      const wait = WAITS[Math.min(tries++, WAITS.length - 1)] ?? 8000
      // Spread out, so that a whole room does not come back in the same instant.
      retry = setTimeout(connect, wait * (1 + Math.random() * 0.3))
      mine.close()
    }
    mine.addEventListener('close', lost)
  }

  /** The network or the tab is back: do not sit out a long wait, or trust an old connection. */
  const hurry = () => {
    if (document.visibilityState !== 'visible') return
    if (retry !== undefined) connect()
    else if (socket.readyState === WebSocket.OPEN) check(PONG_WITHIN_ON_RETURN)
  }

  const stop = () => {
    finished = true
    stopTimers()
    window.removeEventListener('online', hurry)
    document.removeEventListener('visibilitychange', hurry)
  }

  window.addEventListener('online', hurry)
  document.addEventListener('visibilitychange', hurry)
  connect()

  return {
    send(message) {
      if (socket.readyState !== WebSocket.OPEN) return false
      socket.send(JSON.stringify(message))
      if (silence === undefined && Date.now() - heardAt > QUIET) check(PONG_WITHIN)
      return true
    },
    close() {
      stop()
      socket.close()
    },
  }
}
