import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { storeResult } from '../../shared/api/queryClient'
import {
  chooseFeatureRating,
  CORPUS_QUERY,
  featureRating,
  HIGHEST_RATING,
  isActive,
  isStarter,
  LOWEST_RATING,
  requestCorpusStatus,
  type CorpusStatus,
  type FeatureKey,
} from './puzzleCorpus'
import styles from './PuzzleTraining.module.css'

/** How often the page asks whether the puzzles of a new rating are ready. */
const WAITING_POLL_MS = 2_000

/**
 * Whether the new puzzles are not on this Mac yet. While an import stores the library again, the
 * downloaded file is its own, so it no longer counts as kept.
 */
function needsDownload({ latestImport, stored, fileKept }: CorpusStatus) {
  if (latestImport !== null && isActive(latestImport.phase)) return latestImport.phase === 'downloading' && isStarter(stored)
  return isStarter(stored) || !fileKept
}

/**
 * The rating one feature trains at (docs/specs/player-rating.md, decision 1): the app's, or one set
 * here for this feature only. `onReady` runs once the puzzles of a new rating are there. A failed
 * read shows nothing: the feature works without this line.
 */
export function FeatureRating({ feature, name, onReady, onChanged }: {
  feature: FeatureKey
  /** The feature in a sentence, such as "Tactical recognition". */
  name: string
  onReady: () => void
  /** Runs once a rating was saved, even when its puzzles are not ready. */
  onChanged?: () => void
}) {
  const queryClient = useQueryClient()
  const corpus = useQuery({
    queryKey: CORPUS_QUERY,
    queryFn: ({ signal }) => requestCorpusStatus(signal),
    refetchInterval: (query) => featureRating(query.state.data, feature)?.waiting === true ? WAITING_POLL_MS : false,
  })
  const [typed, setTyped] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const id = useId()
  const changeRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const wasOpen = useRef(false)
  const wasWaiting = useRef(false)
  const current = featureRating(corpus.data, feature)
  const open = typed !== null
  const waiting = current?.waiting === true
  const ready = useEffectEvent(onReady)

  useEffect(() => {
    if (open) inputRef.current?.focus()
    else if (wasOpen.current) changeRef.current?.focus()
    wasOpen.current = open
  }, [open])

  useEffect(() => {
    if (wasWaiting.current && !waiting) ready()
    wasWaiting.current = waiting
  }, [waiting])

  if (corpus.data === undefined || current === undefined) return null
  const { level } = corpus.data
  const rating = Number(typed)
  const valid = open && typed.trim() !== '' && Number.isInteger(rating) && rating >= LOWEST_RATING && rating <= HIGHEST_RATING

  const change = async (next: number | null) => {
    setBusy(true)
    setFailed(false)
    try {
      await storeResult(queryClient, CORPUS_QUERY, await chooseFeatureRating(feature, next))
      setTyped(null)
      onChanged?.()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (valid && !busy) void change(rating)
  }

  // Woodpecker's puzzles follow the app's rating even when the owner chose the library's ratings.
  const followsRating = level.automatic || feature === 'woodpecker'
  const range = `${current.low}–${current.high - 1}`
  return <section className={styles.featureRating} aria-label={`Rating for ${name}`}>
    <p>
      {current.rating === null
        ? followsRating
          ? <>{name} follows your rating, {level.rating}: puzzles rated {range}.</>
          : <>{name}: puzzles rated {range}, the ratings you chose in Settings.</>
        : <>{name}: puzzles rated {range}, from the rating set here, {current.rating}.</>}
    </p>
    <p role="status">
      {waiting && (needsDownload(corpus.data)
        ? 'The puzzles for the new rating come with the next download of the whole library.'
        : 'Preparing the puzzles for the new rating. Until then you keep these.')}
    </p>
    {!open && <div className={styles.actions}>
      <button ref={changeRef} className={styles.secondaryButton} type="button" disabled={busy}
        onClick={() => setTyped(String(current.rating ?? level.rating))}>
        Change the rating here
      </button>
      {current.rating !== null && <button className={styles.textButton} type="button" disabled={busy}
        onClick={() => void change(null)}>
        {followsRating ? <>Use the app&rsquo;s rating, {level.rating}</> : 'Use the ratings chosen in Settings'}
      </button>}
    </div>}
    {open && <form onSubmit={save}>
      <div className={styles.field}>
        <label htmlFor={id}>Rating for {name} only</label>
        <input ref={inputRef} id={id} type="number" min={LOWEST_RATING} max={HIGHEST_RATING} value={typed}
          aria-describedby={`${id}-hint`} onChange={(event) => setTyped(event.target.value)} />
      </div>
      <p id={`${id}-hint`} className={styles.muted}>
        A whole number from {LOWEST_RATING} to {HIGHEST_RATING}. Lower it when the puzzles are too hard, raise it when
        they are too easy. Your other features keep their rating.
      </p>
      <div className={styles.actions}>
        <button className={styles.primaryButton} type="submit" disabled={busy || !valid}>Save</button>
        <button className={styles.secondaryButton} type="button" disabled={busy}
          onClick={() => { setTyped(null); setFailed(false) }}>Cancel</button>
      </div>
    </form>}
    {failed && <p className={styles.error} role="alert">The rating could not be changed. Please try again.</p>}
  </section>
}
