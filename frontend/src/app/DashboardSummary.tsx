import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import styles from './DashboardSummary.module.css'
import panelStyles from '../shared/ui/Panel.module.css'
import { CatalogRequestError, EMPTY_CATALOG_FILTERS, requestCatalogTotal, type CatalogFilters } from '../features/games/gameCatalog'
import { loadOverview } from '../features/puzzles/ownPuzzleApi'
import { CorpusRequestError, requestCorpusStatus, type LibraryLevel } from '../features/puzzles/puzzleCorpus'
import { PuzzleRequestError } from '../features/puzzles/puzzles'
import {
  latestRatingPoint,
  RatingContextRequestError,
  requestRatingContext,
  type RatingContext,
} from '../features/games/ratingContext'
import type { AccountAccess } from '../shared/ui/AccountPending'
import { routePath } from '../shared/ui/routePath'
import { SETTINGS } from '../shared/ui/settingsRoute'

type SessionFailure = 'not_connected' | 'session_unavailable'

/** A value still loading, loaded (null when there is none), or failed. */
type Loaded<T> = { kind: 'loading' } | { kind: 'ready'; value: T } | { kind: 'failed' }

/** A rating and when it was last updated: null when the site has no rating at that speed. */
export type DatedRating = { rating: number; updatedAt: string } | null

type Facts = {
  storedLichessRapid: Loaded<DatedRating>
  chessComRapid: Loaded<DatedRating>
  library: Loaded<{ puzzles: number | null; level: LibraryLevel }>
  games: Loaded<{ lichess: number; chesscom: number }>
  analyzed: Loaded<number>
  ownPuzzles: Loaded<number>
}

const LOADING = { kind: 'loading' } as const
const ALL_LOADING: Facts = {
  storedLichessRapid: LOADING, chessComRapid: LOADING, library: LOADING, games: LOADING, analyzed: LOADING, ownPuzzles: LOADING,
}

/**
 * The Dashboard's summary card: the Rapid rating of both sites in one small box, each with when
 * it was last updated, then a few numbers about what is stored on this Mac. Everything needs the
 * Lichess connection. Lichess's rating is the one read from Lichess with the session; Chess.com's
 * is the one after the newest stored rated Rapid game, so its time is that game's. Without the
 * Lichess connection, Lichess's is shown the same way as Chess.com's (owner decision 20).
 */
export function DashboardSummary({
  connectionState,
  lichessRapid,
  onSessionFailure,
}: {
  connectionState: AccountAccess
  /** The live Lichess rating, or 'stored' when Lichess is not connected. */
  lichessRapid: DatedRating | 'stored'
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const connected = connectionState === 'connected'
  const storedLichess = lichessRapid === 'stored'
  const [facts, setFacts] = useState<Facts>(ALL_LOADING)
  // Raised by Try again: every fact is read once more.
  const [attempt, setAttempt] = useState(0)
  const retry = () => {
    setFacts(ALL_LOADING)
    setAttempt((count) => count + 1)
  }
  const failed = Object.entries(facts).some(([key, fact]) =>
    fact.kind === 'failed' && (key !== 'storedLichessRapid' || storedLichess))

  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    const settle = <K extends keyof Facts, T>(
      key: K,
      request: Promise<T>,
      value: (loaded: T) => Facts[K] extends Loaded<infer V> ? V : never,
    ) => {
      request
        .then((loaded) => setFacts((current) => ({ ...current, [key]: { kind: 'ready', value: value(loaded) } })))
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return
          const failure = sessionFailure(error)
          if (failure !== null) onSessionFailure(failure)
          setFacts((current) => ({ ...current, [key]: { kind: 'failed' } }))
        })
    }
    const newestRapid = (context: RatingContext): DatedRating => {
      const point = latestRatingPoint(context, 'rapid')
      return point === null ? null : { rating: point.rating, updatedAt: point.playedAt }
    }
    if (storedLichess) settle('storedLichessRapid', requestRatingContext(controller.signal, 'lichess'), newestRapid)
    settle('chessComRapid', requestRatingContext(controller.signal, 'chesscom'), newestRapid)
    settle('library', requestCorpusStatus(controller.signal), (status) => ({
      puzzles: status.stored?.recordCount ?? null, level: status.level,
    }))
    // Both sites' games only: bot games stay out of the Dashboard (docs/specs/bot-games.md, decision 6).
    const bothSites = (filters: Partial<CatalogFilters>) => Promise.all((['lichess', 'chesscom'] as const).map((source) =>
      requestCatalogTotal(controller.signal, { ...EMPTY_CATALOG_FILTERS, ...filters, source })))
    settle('games', bothSites({}), ([lichess, chesscom]) => ({ lichess, chesscom }))
    settle('analyzed', bothSites({ analysis: 'analyzed' }), ([lichess, chesscom]) => lichess + chesscom)
    settle('ownPuzzles', loadOverview(controller.signal), (overview) => overview.groups.total)
    return () => controller.abort()
  }, [connected, storedLichess, onSessionFailure, attempt])

  return (
    <section className={styles.summary} aria-label="Summary">
      <div className={styles.ratings} role="group" aria-labelledby="ratings-title">
        <h2 id="ratings-title">Ratings</h2>
        {connected ? (
          <div className={styles.ratingRow}>
            <Rating site="Lichess" value={storedLichess ? facts.storedLichessRapid : { kind: 'ready', value: lichessRapid }} />
            <Rating site="Chess.com" value={facts.chessComRapid} />
          </div>
        ) : (
          <p className={styles.muted}>{connectionState === 'checking' ? 'Loading…' : 'Could not be loaded'}</p>
        )}
      </div>
      {connected && facts.library.kind === 'ready' && <TrainingRating level={facts.library.value.level} />}

      {connected && (
        <dl className={styles.facts}>
          {/* The latest verified Lichess snapshot's records: puzzles kept from an older snapshot are not counted. */}
          <Fact label="Lichess puzzles imported" value={shown(facts.library, ({ puzzles }) =>
            puzzles === null ? 'None yet' : puzzles.toLocaleString('en-US'))} />
          <Fact label="Games stored" value={shown(facts.games, ({ lichess, chesscom }) =>
            `${(lichess + chesscom).toLocaleString('en-US')} (${lichess.toLocaleString('en-US')} Lichess, ${chesscom.toLocaleString('en-US')} Chess.com)`)} />
          <Fact label="Games analyzed" value={shown(facts.analyzed, (count) => count.toLocaleString('en-US'))} />
          <Fact label="Own Puzzles" value={shown(facts.ownPuzzles, (count) => count.toLocaleString('en-US'))} />
        </dl>
      )}
      {connected && failed && (
        <div className={panelStyles.notice} role="alert">
          <p>Some of these could not be loaded.</p>
          <button type="button" onClick={retry}>Try again</button>
        </div>
      )}
    </section>
  )
}

/** The rating every feature follows, and how to change it (docs/specs/player-rating.md). */
function TrainingRating({ level: { rating, source } }: { level: LibraryLevel }) {
  const settings = <Link to={routePath(SETTINGS)}>Settings</Link>
  return (
    <p className={styles.trainingRating}>
      <strong>Training at {rating}.</strong>{' '}
      {source === 'default'
        ? <>This is the default for every feature. Connect Lichess to use your own rating, or set one in {settings}.</>
        : source === 'lichess'
          ? <>This is your best Lichess puzzle rating. You can set another in {settings}.</>
          : <>You set this rating in {settings}.</>}
    </p>
  )
}

function Rating({ site, value }: { site: string; value: Loaded<DatedRating> }) {
  const updatedAt = value.kind === 'ready' && value.value !== null ? value.value.updatedAt : null
  return (
    <div className={styles.rating} aria-label={`${site} Rapid rating`} role="group">
      <span className={styles.site}>{site}</span>
      <span className={styles.speed}>Rapid</span>
      <span className={styles.value}>
        {shown(value, (rated) => rated === null ? 'Not rated' : rated.rating.toLocaleString('en-US'))}
      </span>
      {updatedAt !== null && (
        <span className={styles.updated}>
          Updated <time dateTime={updatedAt}>{formatUpdated(updatedAt)}</time>
        </span>
      )}
    </div>
  )
}

/** A date and time in the Mac's own time zone, such as "2 Nov 2026, 14:05". */
function formatUpdated(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value))
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function shown<T>(loaded: Loaded<T>, text: (value: T) => string) {
  if (loaded.kind === 'loading') return 'Loading…'
  if (loaded.kind === 'failed') return 'Could not be loaded'
  return text(loaded.value)
}

/** A lost or unavailable session from any of the summary's requests, or null for any other failure. */
function sessionFailure(error: unknown): SessionFailure | null {
  const kind = error instanceof RatingContextRequestError || error instanceof CatalogRequestError ||
      error instanceof CorpusRequestError ? error.failure
    : error instanceof PuzzleRequestError ? error.code
      : null
  return kind === 'not_connected' || kind === 'session_unavailable' ? kind : null
}
