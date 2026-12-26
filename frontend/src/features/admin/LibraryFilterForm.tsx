import { useEffect, useId, useRef, useState } from 'react'
import styles from './AdminPuzzleCorpus.module.css'
import { formatBytes, formatNumber } from './corpusFormat'
import {
  CorpusRequestError,
  previewLibrary,
  type CorpusStatus,
  type LibraryChoice,
  type LibraryFilter,
  type LibraryLevel,
  type LibraryPreview,
} from '../puzzles/puzzleCorpus'

type Quality = 'all' | 'standard' | 'strict' | 'custom'
type Limits = Pick<LibraryFilter, 'maxDeviation' | 'minPopularity' | 'minPlays'>

const PRESETS: Record<Exclude<Quality, 'custom'>, Limits> = {
  all: { maxDeviation: 500, minPopularity: -100, minPlays: 0 },
  standard: { maxDeviation: 90, minPopularity: 80, minPlays: 200 },
  strict: { maxDeviation: 80, minPopularity: 90, minPlays: 1000 },
}

/** The bounds of com.chesstweek.puzzles.api.PuzzleLibraryFilter. */
const LIMIT_BOUNDS: Record<keyof Limits, [number, number]> = {
  maxDeviation: [0, 500],
  minPopularity: [-100, 100],
  minPlays: [0, 1_000_000],
}
const LIMIT_NAMES = ['maxDeviation', 'minPopularity', 'minPlays'] as const

/** Lichess rates Puzzles from about 400 to 3300. */
const LOWEST = 400
const HIGHEST = 3400
const STEP = 50
const STARTS = Array.from({ length: (HIGHEST - LOWEST) / STEP }, (_, index) => LOWEST + index * STEP)

const WHOLE: LibraryFilter = { lowRating: null, highRating: null, ...PRESETS.all }

/** Which ratings to keep: the Lichess puzzle rating's level, a range of the owner's, or all. */
type Ratings = 'level' | 'range' | 'all'
type Draft = { ratings: Ratings; low: number; high: number; quality: Quality; limits: Record<keyof Limits, string> }

/** The saved choice, or the recommended one while nothing was chosen: the level, with Standard quality. */
function startingDraft({ filter, level }: CorpusStatus): Draft {
  const draft = draftOf(filter ?? { ...WHOLE, ...(level.rating === null ? {} : PRESETS.standard) })
  return level.automatic && level.rating !== null
    ? { ...draft, ratings: 'level', low: level.rating.low, high: level.rating.high }
    : draft
}

function draftOf(filter: LibraryFilter): Draft {
  const preset = (['all', 'standard', 'strict'] as const).find((name) => (
    LIMIT_NAMES.every((key) => PRESETS[name][key] === filter[key])
  ))
  return {
    ratings: filter.lowRating !== null ? 'range' : 'all',
    low: filter.lowRating ?? 1400,
    high: filter.highRating ?? 1800,
    quality: preset ?? 'custom',
    limits: limitsText(filter),
  }
}

function limitsText(limits: Limits): Draft['limits'] {
  return {
    maxDeviation: String(limits.maxDeviation),
    minPopularity: String(limits.minPopularity),
    minPlays: String(limits.minPlays),
  }
}

/** The filter a draft describes, or null while a value is missing or out of bounds. */
function filterOf(draft: Draft): LibraryFilter | null {
  const ranged = draft.ratings !== 'all'
  if (ranged && draft.low >= draft.high) return null
  const limits = { ...PRESETS.all }
  for (const key of LIMIT_NAMES) {
    const [least, most] = LIMIT_BOUNDS[key]
    const value = Number(draft.limits[key])
    if (draft.limits[key].trim() === '' || !Number.isInteger(value) || value < least || value > most) return null
    limits[key] = value
  }
  return { lowRating: ranged ? draft.low : null, highRating: ranged ? draft.high : null, ...limits }
}

function sameFilter(left: LibraryFilter, right: LibraryFilter) {
  return left.lowRating === right.lowRating && left.highRating === right.highRating
    && LIMIT_NAMES.every((key) => left[key] === right[key])
}

type Counting = { kind: 'idle' } | { kind: 'counting' } | { kind: 'failed' }
  | { kind: 'ready'; filter: LibraryFilter; preview: LibraryPreview }

/**
 * Chooses which Puzzles the library keeps (docs/specs/puzzle-library-filter.md). A choice is applied
 * only after its preview, which says what it would remove.
 */
export function LibraryFilterForm({ status, disabled, onApply, onCurrentRating, onSessionFailure }: {
  status: CorpusStatus
  disabled: boolean
  onApply: (choice: LibraryChoice) => void
  onCurrentRating: () => void
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
}) {
  const id = useId()
  // Null until the owner changes something, so a level read meanwhile shows at once.
  const [edited, setEdited] = useState<Draft | null>(null)
  const rating = status.level.rating
  const chosen = edited ?? startingDraft(status)
  const draft = chosen.ratings === 'level' && rating !== null
    ? { ...chosen, low: rating.low, high: rating.high } : chosen
  const [lastCounting, setCounting] = useState<Counting>({ kind: 'idle' })
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  const filter = filterOf(draft)
  const waiting = status.latestImport?.phase === 'paused'
  const automatic = draft.ratings === 'level'
  const unchanged = !waiting && automatic === (status.level.automatic && rating !== null)
    && filter !== null && status.filter !== null && sameFilter(filter, status.filter)
  // A preview counted before the level moved describes other ratings.
  const counting: Counting = lastCounting.kind === 'ready' && (filter === null || !sameFilter(filter, lastCounting.filter))
    ? { kind: 'idle' } : lastCounting
  const needsDownload = !status.fileKept && !waiting
  const needsCheck = needsDownload && status.lastCheck === null

  /** A preview belongs to one choice, so changing the choice drops it. */
  const reset = (next: Draft | null) => {
    request.current?.abort()
    setCounting({ kind: 'idle' })
    setEdited(next)
  }
  const change = (part: Partial<Draft>) => reset({ ...draft, ...part })

  const count = async (counted: LibraryFilter) => {
    const controller = new AbortController()
    request.current = controller
    setCounting({ kind: 'counting' })
    try {
      const preview = await previewLibrary(counted, controller.signal)
      if (!controller.signal.aborted) setCounting({ kind: 'ready', filter: counted, preview })
    } catch (error: unknown) {
      if (controller.signal.aborted) return
      setCounting({ kind: 'failed' })
      if (error instanceof CorpusRequestError
        && (error.failure === 'not_connected' || error.failure === 'session_unavailable')) {
        onSessionFailure(error.failure)
      }
    }
  }

  return (
    <section className={styles.section} aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className={styles.subheading}>Which Puzzles to keep</h3>
      <p className={styles.muted}>
        {status.filter === null ? 'Not chosen yet.' : `Now: ${describe(status.filter)}.`} Tactic patterns, Openings
        Puzzles and Study this variation use the ratings you keep. Puzzles you have attempted or that are in your
        Training Lists always stay.
      </p>
      <div className={styles.fields}>
        <label>
          <span>Ratings</span>
          <select
            value={draft.ratings}
            disabled={disabled}
            onChange={(event) => change({ ratings: event.target.value as Ratings })}
          >
            {rating !== null && <option value="level">My Lichess puzzle rating (recommended)</option>}
            <option value="all">All ratings</option>
            <option value="range">A range</option>
          </select>
        </label>
        {draft.ratings === 'range' && <>
          <label>
            <span>From</span>
            <select value={draft.low} disabled={disabled} onChange={(event) => change({ low: Number(event.target.value) })}>
              {STARTS.map((rating) => <option key={rating} value={rating}>{rating}</option>)}
            </select>
          </label>
          <label>
            <span>To</span>
            <select value={draft.high} disabled={disabled} onChange={(event) => change({ high: Number(event.target.value) })}>
              {STARTS.map((rating) => <option key={rating} value={rating + STEP}>{rating + STEP - 1}</option>)}
            </select>
          </label>
        </>}
        <label>
          <span>Quality</span>
          <select
            value={draft.quality}
            disabled={disabled}
            onChange={(event) => {
              const quality = event.target.value as Quality
              change({ quality, limits: quality === 'custom' ? draft.limits : limitsText(PRESETS[quality]) })
            }}
          >
            <option value="all">All</option>
            <option value="standard">Standard</option>
            <option value="strict">Strict</option>
            <option value="custom">Advanced</option>
          </select>
        </label>
        {draft.quality === 'custom' && <>
          <LimitField name="maxDeviation" label="Highest rating deviation" draft={draft} disabled={disabled} onChange={change} />
          <LimitField name="minPopularity" label="Lowest popularity" draft={draft} disabled={disabled} onChange={change} />
          <LimitField name="minPlays" label="Fewest plays" draft={draft} disabled={disabled} onChange={change} />
        </>}
      </div>
      <LevelText level={status.level} automatic={automatic} disabled={disabled} onCurrentRating={onCurrentRating} />
      <p className={styles.muted}>
        Rating deviation is how uncertain a Puzzle’s rating is, so lower is better. Popularity runs from −100 to 100.
      </p>
      {filter === null && <p className={styles.error} role="alert">{
        draft.ratings === 'range' && draft.low >= draft.high
          ? 'The first rating must be below the last one.'
          : 'Use whole numbers: deviation 0 to 500, popularity −100 to 100, plays 0 to 1,000,000.'
      }</p>}

      {counting.kind !== 'ready' && (
        <div className={styles.actions}>
          <button
            className={styles.secondaryButton}
            type="button"
            disabled={disabled || filter === null || unchanged || counting.kind === 'counting'}
            onClick={() => { if (filter !== null) void count(filter) }}
          >
            {counting.kind === 'counting' ? 'Counting…' : 'Preview'}
          </button>
        </div>
      )}
      <div aria-live="polite">
        {unchanged && status.stored !== null && (
          <p className={styles.muted}>This is what your library keeps now.</p>
        )}
        {counting.kind === 'counting' && <p className={styles.muted}>Counting Puzzles. This can take a minute.</p>}
        {counting.kind === 'failed' && <p className={styles.error}>The Puzzles could not be counted. Try again.</p>}
        {counting.kind === 'ready' && <PreviewText preview={counting.preview} />}
      </div>

      {counting.kind === 'ready' && filter !== null && <>
        {needsDownload && (
          <p className={styles.muted}>
            {needsCheck
              ? 'The snapshot is no longer on this Mac, so it has to be downloaded again. Check for update first.'
              : 'The snapshot is no longer on this Mac, so it is downloaded again first.'}
          </p>
        )}
        <div className={styles.actions}>
          <button
            className={styles.primaryButton}
            type="button"
            disabled={disabled || needsCheck}
            onClick={() => {
              // The preview describes the library before this change, so it ends here.
              setCounting({ kind: 'idle' })
              onApply({ ...filter, automatic })
            }}
          >
            {counting.preview.removedPuzzles > 0 ? 'Remove and rebuild' : 'Keep these Puzzles'}
          </button>
          <button
            className={styles.secondaryButton}
            type="button"
            onClick={() => reset(null)}
          >
            {status.stored === null ? 'Choose again' : 'Keep current library'}
          </button>
        </div>
      </>}
    </section>
  )
}

/** What the level keeps and why; and the way back to a lower current rating. */
function LevelText({ level, automatic, disabled, onCurrentRating }: {
  level: LibraryLevel
  automatic: boolean
  disabled: boolean
  onCurrentRating: () => void
}) {
  const { rating } = level
  if (rating === null) {
    return <p className={styles.muted}>
      Connect Lichess, and solve a puzzle there, to let the ratings follow your Lichess puzzle rating.
    </p>
  }
  if (!automatic) return null
  return <>
    <p className={styles.muted}>
      Your best Lichess puzzle rating is {rating.best}, so the library keeps {rating.low}–{rating.high - 1}. It moves up
      by {STEP} when you reach {rating.high + STEP}, and stays when your rating drops.
    </p>
    {level.automatic && level.waiting && <p className={styles.muted}>
      The library does not have these ratings yet. It is updated when no import is running and the snapshot is on this Mac.
    </p>}
    {rating.current < rating.best && <div className={styles.actions}>
      <button className={styles.secondaryButton} type="button" disabled={disabled} onClick={onCurrentRating}>
        Use my current rating, {rating.current}
      </button>
    </div>}
  </>
}

function LimitField({ name, label, draft, disabled, onChange }: {
  name: keyof Limits
  label: string
  draft: Draft
  disabled: boolean
  onChange: (part: Partial<Draft>) => void
}) {
  const [least, most] = LIMIT_BOUNDS[name]
  return (
    <label>
      <span>{label}</span>
      <input
        type="number"
        min={least}
        max={most}
        value={draft.limits[name]}
        disabled={disabled}
        onChange={(event) => onChange({ limits: { ...draft.limits, [name]: event.target.value } })}
      />
    </label>
  )
}

function PreviewText({ preview }: { preview: LibraryPreview }) {
  const warns = preview.removedPuzzles > 0 || preview.placesReset > 0
  return <>
    <p className={styles.result}>
      {preview.puzzles === null || preview.databaseBytes === null
        ? 'How many Puzzles this keeps is known after the download.'
        : `Keeps ${formatNumber(preview.puzzles)} Puzzles. The database will hold about ${formatBytes(preview.databaseBytes)}.`}
    </p>
    {warns && (
      <p className={styles.warningText}>
        {preview.removedPuzzles > 0 && <>
          <strong>Removes {formatNumber(preview.removedPuzzles)} stored Puzzles.</strong>{' '}
          Run Check and compact afterwards to give their space back.{' '}
        </>}
        {preview.placesReset > 0 && `Forgets your place in ${formatNumber(preview.placesReset)} ${
          preview.placesReset === 1 ? 'package' : 'packages'} whose ratings change. `}
        {preview.keptForHistory > 0 && `${formatNumber(preview.keptForHistory)} ${
          preview.keptForHistory === 1 ? 'Puzzle stays' : 'Puzzles stay'} because of your history.`}
      </p>
    )}
  </>
}

/** Such as "1400–1799, rating deviation 90 or less, popularity 80 or more, at least 200 plays". */
function describe(filter: LibraryFilter) {
  return [
    filter.lowRating === null || filter.highRating === null
      ? 'all ratings' : `${filter.lowRating}–${filter.highRating - 1}`,
    filter.maxDeviation < PRESETS.all.maxDeviation ? `rating deviation ${filter.maxDeviation} or less` : null,
    filter.minPopularity > PRESETS.all.minPopularity ? `popularity ${filter.minPopularity} or more` : null,
    filter.minPlays > PRESETS.all.minPlays ? `at least ${formatNumber(filter.minPlays)} plays` : null,
  ].filter((part) => part !== null).join(', ')
}
