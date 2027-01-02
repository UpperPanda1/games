import { type AdminOverview, dayOf, WORD_LENGTH } from '@games/core'
import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { longDate } from '../lib/dates.ts'
import { RequestError, refreshPack, request } from '../lib/queries.ts'
import controls from '../ui/controls.module.css'
import { ErrorText } from '../ui/error-text.tsx'
import styles from './admin.module.css'

/** Kept until the tab closes, so that a reload does not ask for the key again. */
const KEY = 'admin-key'

interface Change {
  path?: string
  method?: 'POST' | 'DELETE'
  body?: unknown
}

type Send = UseMutationResult<AdminOverview, Error, Change>

/** Every request answers with a fresh overview, so the last answer is all the page needs. */
function useAdmin(key: string, onAnswer: (overview: AdminOverview) => void): Send {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ path = '', method, body }: Change) => {
      const response = await request(`/api/admin${path}`, {
        ...(method && { method }),
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      })
      return response.json()
    },
    onSuccess: (overview, { method }) => {
      onAnswer(overview)
      // The owner looks at the site next, and a recent copy would not show what has changed.
      if (method) void refreshPack(client)
    },
  })
}

/** Where the owner adds days, reads reports and switches the puzzles off. */
export function Admin() {
  const [key, setKey] = useState(() => sessionStorage.getItem(KEY) ?? '')
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const {
    mutate: load,
    error,
    isPending,
  } = useAdmin(key, (answer) => {
    sessionStorage.setItem(KEY, key)
    setOverview(answer)
  })

  // Only once, for a key that was kept from before. A key being typed waits for the button.
  useEffect(() => {
    if (key) load({})
  }, [])

  const enter = (event: FormEvent) => {
    event.preventDefault()
    load({})
  }
  return (
    <main className={styles.page}>
      <title>Owner</title>
      <h1>Owner</h1>
      {overview ? (
        <>
          <NextDay adminKey={key} overview={overview} onAnswer={setOverview} />
          <Switch adminKey={key} overview={overview} onAnswer={setOverview} />
          <Reports adminKey={key} overview={overview} onAnswer={setOverview} />
        </>
      ) : (
        <form className={styles.form} onSubmit={enter}>
          <label htmlFor="key">Key</label>
          <input
            id="key"
            type="password"
            className={controls.input}
            required
            autoComplete="current-password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
          <button type="submit" className={controls.primary} disabled={isPending}>
            Open
          </button>
          <ErrorText error={error} />
        </form>
      )}
    </main>
  )
}

interface PartProps {
  adminKey: string
  overview: AdminOverview
  onAnswer(overview: AdminOverview): void
}

function NextDay({ adminKey, overview: { next, due, count }, onAnswer }: PartProps) {
  // Empty means the next day. A number means that an older day is being corrected.
  const [older, setOlder] = useState('')
  const [word, setWord] = useState('')
  const [again, setAgain] = useState('')
  const [saved, setSaved] = useState<number | null>(null)
  const no = older === '' ? next.no : Number(older)
  const save = useAdmin(adminKey, (answer) => {
    setSaved(no)
    setWord('')
    setAgain('')
    setOlder('')
    onAnswer(answer)
  })

  const unsure = save.error instanceof RequestError && save.error.code === 'confirm'
  const send = (confirm: boolean) => {
    setSaved(null)
    save.mutate({
      path: '/puzzles',
      method: 'POST',
      body: { no, answer: word.toLowerCase(), again: again.toLowerCase(), confirm },
    })
  }
  const edit = (set: (value: string) => void) => (value: string) => {
    set(value.trim())
    // A question about another word must not be answered for this one.
    save.reset()
    setSaved(null)
  }

  return (
    <section>
      <h2>Add a day</h2>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          send(false)
        }}
      >
        <p>
          {due === 0
            ? 'The archive is up to date.'
            : `${due} ${due === 1 ? 'day is' : 'days are'} due.`}{' '}
          Next is #{next.no}, {longDate(next.day)}. A day can be added once it has begun, and
          players get it at once.
        </p>
        <div className={styles.fields}>
          <Field label="Word" value={word} onChange={edit(setWord)} />
          <Field label="The word again" value={again} onChange={edit(setAgain)} />
        </div>
        <details>
          <summary>Correct an older day instead</summary>
          <label className={styles.form}>
            Puzzle number
            <input
              className={controls.input}
              type="number"
              min={0}
              max={count - 1}
              value={older}
              onChange={(event) => edit(setOlder)(event.target.value)}
            />
          </label>
        </details>
        <button type="submit" className={controls.primary} disabled={save.isPending}>
          Save #{no}
        </button>
        {older !== '' && <p className={styles.note}>{longDate(dayOf(no))}</p>}
        <p role="status">{saved !== null && `Saved #${saved}`}</p>
        <ErrorText error={save.error} />
        {unsure && (
          <button type="button" className={controls.button} onClick={() => send(true)}>
            Yes, use it
          </button>
        )}
      </form>
    </section>
  )
}

function Field(props: { label: string; value: string; onChange(value: string): void }) {
  return (
    <label>
      {props.label}
      <input
        className={controls.input}
        required
        minLength={WORD_LENGTH}
        maxLength={WORD_LENGTH}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </label>
  )
}

function Switch({ adminKey, overview: { enabled, count }, onAnswer }: PartProps) {
  const [sure, setSure] = useState(false)
  const change = useAdmin(adminKey, (answer) => {
    setSure(false)
    onAnswer(answer)
  })
  const turn = (on: boolean) =>
    change.mutate({ path: '/pack', method: 'POST', body: { enabled: on } })

  return (
    <section>
      <h2>Past puzzles</h2>
      <p>
        {enabled
          ? `On. ${count.toLocaleString('en')} puzzles are stored.`
          : 'Off. Nobody can play past puzzles. Rooms with dictionary words still work.'}
      </p>
      {sure && (
        <p>
          The calendar and all past puzzles disappear for everyone, also from devices that open the
          site again. Players keep their results, and you can switch the puzzles back on.
        </p>
      )}
      <div className={styles.buttons}>
        {!enabled && (
          <button type="button" className={controls.primary} onClick={() => turn(true)}>
            Switch the puzzles on
          </button>
        )}
        {enabled && !sure && (
          <button type="button" className={controls.button} onClick={() => setSure(true)}>
            Switch the puzzles off
          </button>
        )}
        {enabled && sure && (
          <>
            <button type="button" className={controls.button} onClick={() => turn(false)}>
              Yes, switch them off
            </button>
            <button type="button" className={controls.button} onClick={() => setSure(false)}>
              Keep them on
            </button>
          </>
        )}
      </div>
      <ErrorText error={change.error} />
    </section>
  )
}

const WHEN = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function Reports({ adminKey, overview: { reports }, onAnswer }: PartProps) {
  const remove = useAdmin(adminKey, onAnswer)
  return (
    <section>
      <h2>Reports</h2>
      {reports[0] && (
        <button
          type="button"
          className={controls.button}
          disabled={remove.isPending}
          onClick={() =>
            remove.mutate({ path: `/reports?upTo=${reports[0]?.id}`, method: 'DELETE' })
          }
        >
          Remove all
        </button>
      )}
      {reports.length === 0 && <p className={styles.note}>None.</p>}
      <ErrorText error={remove.error} />
      <ul className={styles.reports}>
        {reports.map(({ id, sentAt, page, text }) => (
          <li key={id}>
            <span className={styles.note}>
              {WHEN.format(sentAt)},{' '}
              {/^(\/words)?\/play\/past\/\d+$/.test(page) ? <Link to={page}>{page}</Link> : page}
            </span>
            <p>{text}</p>
            <button
              type="button"
              className={controls.button}
              disabled={remove.isPending}
              onClick={() => remove.mutate({ path: `/reports/${id}`, method: 'DELETE' })}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
