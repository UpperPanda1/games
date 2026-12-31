import { useEffect, useRef, useState } from 'react'
import controls from './controls.module.css'

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface Turnstile {
  render(
    box: HTMLElement,
    options: {
      sitekey: string
      theme: 'dark' | 'light' | 'auto'
      size: 'flexible'
      callback(token: string): void
      'expired-callback'(): void
      'error-callback'(): boolean
    },
  ): string
  remove(id: string): void
}

declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

let loading: Promise<Turnstile> | null = null

function load(): Promise<Turnstile> {
  if (loading) return loading
  const started = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject())
    script.onerror = reject
    document.head.append(script)
  })
  // The next try starts over.
  started.catch(() => {
    loading = null
  })
  loading = started
  return started
}

interface Props {
  siteKey: string
  /** Gets a token that works once, or null when it has run out. */
  onToken(token: string | null): void
}

/**
 * Cloudflare Turnstile, which tells people from robots, mostly without asking anything. Give it
 * a new `key` after each use, because a token works only once.
 */
export function HumanCheck({ siteKey, onToken }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [tries, setTries] = useState(0)
  const [broken, setBroken] = useState(false)
  const report = useRef(onToken)
  useEffect(() => {
    report.current = onToken
  })

  useEffect(() => {
    let id: string | undefined
    let gone = false
    load().then(
      (turnstile) => {
        if (gone || !box.current) return
        const { theme } = document.documentElement.dataset
        id = turnstile.render(box.current, {
          sitekey: siteKey,
          theme: theme === 'light' || theme === 'auto' ? theme : 'dark',
          size: 'flexible',
          callback: (token) => report.current(token),
          'expired-callback': () => report.current(null),
          'error-callback': () => {
            setBroken(true)
            return true
          },
        })
      },
      () => setBroken(true),
    )
    return () => {
      gone = true
      if (id !== undefined) window.turnstile?.remove(id)
    }
  }, [siteKey, tries])

  if (broken) {
    const again = () => {
      setBroken(false)
      setTries((n) => n + 1)
    }
    return (
      <p role="alert">
        The check for robots did not load. A content blocker may have stopped it.{' '}
        <button type="button" className={controls.button} onClick={again}>
          Try again
        </button>
      </p>
    )
  }
  return <div ref={box} />
}
