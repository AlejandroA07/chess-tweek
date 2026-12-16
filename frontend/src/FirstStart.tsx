import { useState, type FormEvent } from 'react'
import styles from './FirstStart.module.css'
import { createProfile, isValidName, MAX_NAME_LENGTH, ProfileRequestError, type Profile } from './profileApi'

/**
 * The first start (docs/specs/platform-upgrade.md, Part 2.1, owner decision 12): asks what to call
 * the person and creates this copy's profile. `suggestedName` fills the field, such as the
 * connected Lichess username.
 */
/** The field takes more than the rule allows, so surrounding spaces and long characters fit; the rule decides. */
const FIELD_LIMIT = MAX_NAME_LENGTH * 2

export function FirstStart({ suggestedName, onCreated, onExists }: {
  suggestedName: string
  onCreated: (profile: Profile) => void
  /** Another tab created the profile first: read it again. */
  onExists: () => void
}) {
  const [name, setName] = useState([...suggestedName].slice(0, MAX_NAME_LENGTH).join(''))
  const [state, setState] = useState<'idle' | 'saving'>('idle')
  const [error, setError] = useState<string | null>(null)
  const valid = isValidName(name)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!valid || state === 'saving') return
    setState('saving')
    setError(null)
    createProfile(name.trim()).then(onCreated, (failure: unknown) => {
      setState('idle')
      if (failure instanceof ProfileRequestError && failure.kind === 'invalid_name') {
        setError(`Use 1 to ${MAX_NAME_LENGTH} characters, without line breaks.`)
      } else if (failure instanceof ProfileRequestError && failure.kind === 'exists') {
        onExists()
      } else {
        setError('Your name could not be saved. Please try again.')
      }
    })
  }

  return (
    <main className={styles.page}>
      <section className={styles.panel} aria-labelledby="first-start-title">
        <p className={styles.eyebrow}>Welcome to Chess Tweek</p>
        <h1 id="first-start-title">What should we call you?</h1>
        <p className={styles.lead}>Your name stays on this computer, with the rest of your training.</p>
        <form className={styles.form} onSubmit={submit}>
          <label htmlFor="first-start-name">Your name</label>
          <input
            id="first-start-name"
            type="text"
            value={name}
            maxLength={FIELD_LIMIT}
            autoComplete="nickname"
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
          {error !== null && <p className={styles.error} role="alert">{error}</p>}
          <button className={styles.primaryButton} type="submit" disabled={!valid || state === 'saving'}>
            {state === 'saving' ? 'Saving…' : 'Continue'}
          </button>
        </form>
      </section>
    </main>
  )
}
