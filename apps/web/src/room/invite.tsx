import { useState } from 'react'
import { useCircle } from '../lib/friends.ts'
import controls from '../ui/controls.module.css'
import { roomPath } from './code.ts'
import styles from './room.module.css'

/** Copies the link of a room, for sending to others. */
export function CopyLink({ code }: { code: string }) {
  const [copied, setCopied] = useState('')
  const link = window.location.origin + roomPath(code)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied('Copied')
    } catch {
      setCopied(link)
    }
  }

  return (
    <>
      <button type="button" className={controls.button} onClick={copy}>
        Copy link
      </button>
      <span role="status">{copied}</span>
    </>
  )
}

/** The code and the link of a room. */
export function Invite({ code, locked }: { code: string; locked: boolean }) {
  const circle = useCircle().data
  const seen = circle?.showRooms && circle.friends.length > 0
  return (
    <section aria-labelledby="invite" className={controls.panel} data-accent="right">
      <h2 id="invite">Invite people</h2>
      <div className={styles.share}>
        <span className="sr-only">{code}</span>
        <span className={styles.code} aria-hidden="true">
          {[...code].map((letter, i) => (
            <span key={i}>{letter}</span>
          ))}
        </span>
        <CopyLink code={code} />
      </div>
      {seen && (
        <p className={styles.hint}>
          {locked
            ? 'Your friends see that you are in a room, but cannot join while it is locked.'
            : 'Your friends see this room on their Friends page and can join.'}
        </p>
      )}
    </section>
  )
}
