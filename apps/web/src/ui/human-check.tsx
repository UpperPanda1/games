import { useEffect, useRef } from 'react'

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
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject())
    script.onerror = () => {
      loading = null
      reject()
    }
    document.head.append(script)
  })
  return loading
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
        })
      },
      () => {
        // Without the script no token comes, and the server says what is missing.
      },
    )
    return () => {
      gone = true
      if (id !== undefined) window.turnstile?.remove(id)
    }
  }, [siteKey])

  return <div ref={box} />
}
