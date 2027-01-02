import { useEffect, useState } from 'react'

const SECOND = 1000

/** Whole seconds until a moment on the server's clock, never below 0. */
export function useSecondsLeft(until: number, offset: number): number {
  const [, redraw] = useState(0)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    // Only when the number changes, or a phone would wake up for nothing three times out of four.
    const wait = () => {
      const left = until - Date.now() - offset
      if (left <= 0) return
      timer = setTimeout(
        () => {
          redraw((n) => n + 1)
          wait()
        },
        left % SECOND || SECOND,
      )
    }
    wait()
    return () => clearTimeout(timer)
  }, [until, offset])
  return Math.max(0, Math.ceil((until - Date.now() - offset) / SECOND))
}

interface Props {
  until: number
  offset: number
  className?: string | undefined
}

export function Clock({ until, offset, className }: Props) {
  const left = useSecondsLeft(until, offset)
  const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
  return (
    <span
      className={className}
      role="timer"
      aria-label="Time left"
      data-low={left <= 10 || undefined}
    >
      {text}
    </span>
  )
}

export function Seconds({ until, offset }: Props) {
  return <>{useSecondsLeft(until, offset)}</>
}
