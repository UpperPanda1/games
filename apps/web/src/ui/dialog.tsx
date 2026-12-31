import { type ReactNode, useId, useRef, useState } from 'react'
import controls from './controls.module.css'
import styles from './dialog.module.css'
import { keepFocus } from './keyboard.tsx'

interface Props {
  /** The text of the button that opens it. */
  button: ReactNode
  className: string | undefined
  title: string
  children: ReactNode
}

/** A button, and a sheet over the page that it opens. Escape and a click beside it close it. */
export function Dialog({ button, className, title, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className={className}
        aria-haspopup="dialog"
        // The focus goes back to where it was, and there the next Enter would open it again.
        onPointerDown={keepFocus}
        onClick={() => {
          setOpen(true)
          dialog.current?.showModal()
        }}
      >
        {button}
      </button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape does the same */}
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby={id}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          const { target } = event
          // A link leads away, perhaps to the same screen with something else on it.
          const away = target instanceof Element && target.closest('a')
          if (away || target === dialog.current) dialog.current?.close()
        }}
      >
        <div className={styles.body}>
          <div className={styles.top}>
            <h2 id={id}>{title}</h2>
            <button
              type="button"
              className={controls.button}
              onClick={() => dialog.current?.close()}
            >
              Close
            </button>
          </div>
          {open && children}
        </div>
      </dialog>
    </>
  )
}
