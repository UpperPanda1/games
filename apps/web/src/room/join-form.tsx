import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router'
import controls from '../ui/controls.module.css'
import { roomPath } from './code.ts'
import styles from './rooms.module.css'

/** Takes the code of any room, and leads to the right game. */
export function JoinForm() {
  const [code, setCode] = useState('')
  const navigate = useNavigate()
  const join = (event: FormEvent) => {
    event.preventDefault()
    // People paste the whole link as often as the code.
    const typed = /([^/]+)\/*$/.exec(code.trim().replace(/[?#].*$/, ''))?.[1]
    if (typed) navigate(roomPath(typed.toUpperCase()))
  }

  return (
    <form className={`${controls.panel} ${styles.join}`} onSubmit={join}>
      <label htmlFor="code">Have a code or a link?</label>
      <div className={styles.line}>
        <input
          id="code"
          className={controls.input}
          value={code}
          placeholder="K7MPQ2"
          autoComplete="off"
          autoCapitalize="characters"
          enterKeyHint="go"
          onChange={(event) => setCode(event.target.value)}
        />
        <button type="submit" className={controls.button}>
          Join
        </button>
      </div>
    </form>
  )
}
