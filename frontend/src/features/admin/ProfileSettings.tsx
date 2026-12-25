import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { storeResult } from '../../shared/api/queryClient'
// The settings sections share one look; the Chess.com section's styles are that look.
import styles from './AdminChessCom.module.css'
import {
  chooseConnectedLichessAccount,
  MAX_NAME_LENGTH,
  PROFILE_QUERY,
  ProfileRequestError,
  renameProfile,
  type Profile,
} from '../accounts/profileApi'

/**
 * The "You" section of Settings (docs/specs/no-account-needed.md, rule 4): the local account's name,
 * and, when Lichess is connected as another account than the one importing into the profile,
 * the choice to import from it instead (owner decision 14).
 */
export function ProfileSettings({ profile, connectedLichess }: {
  profile: Profile
  /** The connected Lichess account's id and username, or null when Lichess is not connected. */
  connectedLichess: { id: string; username: string } | null
}) {
  const queryClient = useQueryClient()
  const [typed, setTyped] = useState<string | null>(null)
  const [action, setAction] = useState<'idle' | 'saving' | 'switching'>('idle')
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const draft = typed ?? profile.displayName
  const otherAccount = connectedLichess !== null && profile.lichessAccount !== null &&
    connectedLichess.id !== profile.lichessAccount ? connectedLichess : null

  const store = (next: Profile) => storeResult(queryClient, PROFILE_QUERY, next)

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (action !== 'idle') return
    setAction('saving')
    setMessage(null)
    try {
      await store(await renameProfile(draft.trim()))
      setTyped(null)
      setMessage({ kind: 'success', text: 'Name saved.' })
    } catch (error: unknown) {
      setMessage({
        kind: 'error',
        text: error instanceof ProfileRequestError && error.kind === 'invalid_name'
          ? `Use 1 to ${MAX_NAME_LENGTH} characters, without line breaks.`
          : 'Your name could not be saved. Please try again.',
      })
    } finally {
      setAction('idle')
    }
  }

  const switchAccount = async () => {
    if (action !== 'idle') return
    setAction('switching')
    setMessage(null)
    try {
      await store(await chooseConnectedLichessAccount())
      setMessage({ kind: 'success', text: 'Games you import from this Lichess account now join your data.' })
    } catch {
      setMessage({ kind: 'error', text: 'The Lichess account could not be changed. Please try again.' })
    } finally {
      setAction('idle')
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="profile-title">
      <p className={styles.eyebrow}>You</p>
      <h2 id="profile-title">Your account</h2>
      <p className={styles.muted}>It lives on this Mac, with your games and training. Lichess and Chess.com, below, are optional sources of games.</p>

      <form className={styles.form} onSubmit={(event) => void save(event)}>
        <label htmlFor="profile-name">Your name</label>
        <input
          id="profile-name"
          type="text"
          autoComplete="nickname"
          maxLength={MAX_NAME_LENGTH * 2}
          value={draft}
          onChange={(event) => setTyped(event.target.value)}
        />
        <div className={styles.actions}>
          <button
            className={styles.primaryButton}
            type="submit"
            disabled={action !== 'idle' || draft.trim() === '' || draft.trim() === profile.displayName}
          >
            {action === 'saving' ? 'Saving…' : 'Save Name'}
          </button>
        </div>
      </form>

      {otherAccount !== null && (
        <div role="region" aria-labelledby="profile-lichess-title">
          <h3 id="profile-lichess-title" className={styles.subheading}>
            You are connected to Lichess as {otherAccount.username}
          </h3>
          <p className={styles.muted}>
            Games you import from Lichess join your data only from {profile.lichessAccount}. Games from{' '}
            {otherAccount.username} stay separate unless you choose this account instead; games already imported stay
            where they are.
          </p>
          <div className={styles.actions}>
            <button
              className={styles.secondaryButton}
              type="button"
              disabled={action !== 'idle'}
              onClick={() => void switchAccount()}
            >
              {action === 'switching' ? 'Changing…' : `Import from ${otherAccount.username} from now on`}
            </button>
          </div>
        </div>
      )}

      <div aria-live="polite">
        {message?.kind === 'success' && <p className={styles.message} data-kind="success">{message.text}</p>}
      </div>
      {message?.kind === 'error' && <p className={styles.message} data-kind="error" role="alert">{message.text}</p>}
    </section>
  )
}
