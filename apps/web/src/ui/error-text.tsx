import controls from './controls.module.css'

/** Why something did not work, in the server's own words. */
export function ErrorText({ error }: { error: Error | null }) {
  if (!error) return null
  return (
    <p className={controls.error} role="alert">
      {error.message}
    </p>
  )
}
