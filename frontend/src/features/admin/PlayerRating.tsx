import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { storeResult } from '../../shared/api/queryClient'
// The settings sections share one look; the Chess.com section's styles are that look.
import styles from './AdminChessCom.module.css'
import {
  chooseRating,
  CORPUS_QUERY,
  DEFAULT_RATING,
  HIGHEST_RATING,
  LOWEST_RATING,
  requestCorpusStatus,
  resetRating,
  type CorpusStatus,
  type FeatureKey,
  type LibraryLevel,
  type ResetTarget,
} from '../puzzles/puzzleCorpus'

/**
 * The "Your rating" section of Settings (docs/specs/player-rating.md): the one rating every feature
 * follows, where it comes from, the owner's own rating, and the way back. A failed read is left to
 * the Puzzle library's section, which reads the same status.
 */
export function PlayerRating() {
  const queryClient = useQueryClient()
  const corpus = useQuery({ queryKey: CORPUS_QUERY, queryFn: ({ signal }) => requestCorpusStatus(signal) })
  const [typed, setTyped] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const level = corpus.data?.level
  const draft = typed ?? (level === undefined ? '' : String(level.rating))
  const rating = Number(draft)
  const valid = draft.trim() !== '' && Number.isInteger(rating) && rating >= LOWEST_RATING && rating <= HIGHEST_RATING

  const change = async (request: Promise<CorpusStatus>) => {
    setBusy(true)
    setMessage(null)
    try {
      const status = await request
      await storeResult(queryClient, CORPUS_QUERY, status)
      setTyped(null)
      setResetting(false)
      setMessage({ kind: 'success', text: `Your rating is now ${status.level.rating}.` })
    } catch {
      setMessage({ kind: 'error', text: 'Your rating could not be changed. Please try again.' })
    } finally {
      setBusy(false)
    }
  }
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (valid && !busy) void change(chooseRating(rating))
  }
  const reset = (to: ResetTarget) => void change(resetRating(to))

  return (
    <section className={styles.panel} aria-labelledby="player-rating-title">
      <p className={styles.eyebrow}>You</p>
      <h2 id="player-rating-title">Your rating</h2>
      <p className={styles.muted}>{level === undefined ? 'Loading your rating…' : sourceText(level)}</p>
      {level !== undefined && <>
        <p className={styles.muted}>
          Puzzles come from {level.low}–{level.high - 1}, mostly at or below your level.
        </p>
        {level.features.some((feature) => feature.rating !== null) && (
          <p className={styles.muted}>
            With their own rating, set on their pages: {level.features.flatMap((feature) => feature.rating === null
              ? [] : [`${FEATURE_NAMES[feature.feature]} ${feature.rating}`]).join(', ')}.
          </p>
        )}
        <form className={styles.form} onSubmit={save}>
          <label htmlFor="player-rating">Set your own rating</label>
          <input
            id="player-rating"
            type="number"
            min={LOWEST_RATING}
            max={HIGHEST_RATING}
            value={draft}
            aria-describedby="player-rating-hint"
            onChange={(event) => setTyped(event.target.value)}
          />
          <small id="player-rating-hint">
            A whole number from {LOWEST_RATING} to {HIGHEST_RATING}. It is used instead of any other rating.
          </small>
          <div className={styles.actions}>
            <button className={styles.primaryButton} type="submit" disabled={busy || !valid || typed === null}>
              Save Rating
            </button>
            {canReset(level) && !resetting && (
              <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => setResetting(true)}>
                Reset
              </button>
            )}
          </div>
        </form>
        {resetting && (
          <div role="group" aria-labelledby="player-rating-reset">
            <h3 id="player-rating-reset" className={styles.subheading}>Reset your rating to</h3>
            <div className={styles.actions}>
              {level.lichess !== null && (
                <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => reset('lichess')}>
                  Your current Lichess rating, {level.lichess.current}
                </button>
              )}
              <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => reset('default')}>
                The default, {DEFAULT_RATING}
              </button>
              <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => setResetting(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </>}
      <div aria-live="polite">
        {message?.kind === 'success' && <p className={styles.message} data-kind="success">{message.text}</p>}
      </div>
      {message?.kind === 'error' && <p className={styles.message} data-kind="error" role="alert">{message.text}</p>}
    </section>
  )
}

const FEATURE_NAMES: Record<FeatureKey, string> = {
  tactic_patterns: 'Tactic patterns',
  openings_puzzles: 'Openings Puzzles',
  variation_puzzles: 'Study this variation',
  puzzles: 'Random, Themes and Openings',
  woodpecker: 'Woodpecker',
}

function sourceText({ rating, source, lichess }: LibraryLevel) {
  switch (source) {
    case 'owner': return `Every feature uses ${rating}, the rating you set.`
    case 'default': return `Every feature uses ${rating}, the default. Connect Lichess below to use your own rating, or set one here.`
    case 'lichess': return `Every feature uses ${rating}, your best Lichess puzzle rating.${
      lichess !== null && lichess.current < rating ? ` It is ${lichess.current} now; a lower rating changes nothing until you reset.` : ''}`
  }
}

/** There is nothing to go back from at the default. */
function canReset({ source }: LibraryLevel) {
  return source !== 'default'
}
