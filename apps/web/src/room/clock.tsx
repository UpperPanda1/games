import { useEffect, useState } from 'react'

/** Whole seconds until a moment on the server's clock, never below 0. */
export function useSecondsLeft(until: number, offset: number): number {
  const left = () => Math.max(0, Math.ceil((until - Date.now() - offset) / 1000))
  const [, redraw] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => redraw((n) => n + 1), 250)
    return () => clearInterval(timer)
  }, [])
  return left()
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
