import { useEffect, useState } from 'react'
import styles from './DashboardSummary.module.css'
import { CatalogRequestError, EMPTY_CATALOG_FILTERS, requestCatalogTotal } from './gameCatalog'
import { loadOverview } from './ownPuzzleApi'
import { CorpusRequestError, requestCorpusStatus } from './puzzleCorpus'
import { PuzzleRequestError } from './puzzles'
import { RatingContextRequestError, requestRatingContext } from './ratingContext'
import type { ConnectionState } from './thinkingPracticeParts'

type SessionFailure = 'not_connected' | 'session_unavailable'

/** A value still loading, loaded (null when there is none), or failed. */
type Loaded<T> = { kind: 'loading' } | { kind: 'ready'; value: T } | { kind: 'failed' }

type Facts = {
  chessComRapid: Loaded<number | null>
  library: Loaded<number | null>
  games: Loaded<{ lichess: number; chesscom: number }>
  analyzed: Loaded<number>
  ownPuzzles: Loaded<number>
}

const LOADING = { kind: 'loading' } as const

/**
 * The Dashboard's summary card: the Rapid rating of both sites in one small box, then a few
 * numbers about what is stored on this Mac. Everything needs the Lichess connection.
 */
export function DashboardSummary({
  connectionState,
  lichessRapid,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  lichessRapid: number | null
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const connected = connectionState === 'connected'
  const [facts, setFacts] = useState<Facts>({
    chessComRapid: LOADING, library: LOADING, games: LOADING, analyzed: LOADING, ownPuzzles: LOADING,
  })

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
    settle('chessComRapid', requestRatingContext(controller.signal, 'chesscom'), (context) => {
      const points = context.ratings.find((rating) => rating.speed === 'rapid')?.points ?? []
      return points.length > 0 ? points[points.length - 1].rating : null
    })
    settle('library', requestCorpusStatus(controller.signal), (status) => status.stored?.recordCount ?? null)
    settle('games', Promise.all([
      requestCatalogTotal(controller.signal, { ...EMPTY_CATALOG_FILTERS, source: 'lichess' }),
      requestCatalogTotal(controller.signal, { ...EMPTY_CATALOG_FILTERS, source: 'chesscom' }),
    ]), ([lichess, chesscom]) => ({ lichess, chesscom }))
    settle('analyzed', requestCatalogTotal(controller.signal, { ...EMPTY_CATALOG_FILTERS, analysis: 'analyzed' }),
      (total) => total)
    settle('ownPuzzles', loadOverview(controller.signal), (overview) => overview.groups.total)
    return () => controller.abort()
  }, [connected, onSessionFailure])

  return (
    <section className={styles.summary} aria-label="Summary">
      <div className={styles.ratings} role="group" aria-labelledby="ratings-title">
        <h2 id="ratings-title">Ratings</h2>
        {connected ? (
          <div className={styles.ratingRow}>
            <Rating site="Lichess" value={{ kind: 'ready', value: lichessRapid }} />
            <Rating site="Chess.com" value={facts.chessComRapid} />
          </div>
        ) : (
          <p className={styles.muted}>{disconnectedText(connectionState)}</p>
        )}
      </div>

      {connected && (
        <dl className={styles.facts}>
          <Fact label="Puzzles in the library" value={shown(facts.library, (count) =>
            count === null ? 'Not imported yet' : count.toLocaleString('en-US'))} />
          <Fact label="Games stored" value={shown(facts.games, ({ lichess, chesscom }) =>
            `${(lichess + chesscom).toLocaleString('en-US')} (${lichess.toLocaleString('en-US')} Lichess, ${chesscom.toLocaleString('en-US')} Chess.com)`)} />
          <Fact label="Games analyzed" value={shown(facts.analyzed, (count) => count.toLocaleString('en-US'))} />
          <Fact label="Own Puzzles" value={shown(facts.ownPuzzles, (count) => count.toLocaleString('en-US'))} />
        </dl>
      )}
    </section>
  )
}

function Rating({ site, value }: { site: string; value: Loaded<number | null> }) {
  return (
    <div className={styles.rating} aria-label={`${site} Rapid rating`} role="group">
      <span className={styles.site}>{site}</span>
      <span className={styles.speed}>Rapid</span>
      <span className={styles.value}>
        {shown(value, (rating) => rating === null ? 'Not rated' : rating.toLocaleString('en-US'))}
      </span>
    </div>
  )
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

function disconnectedText(connectionState: ConnectionState) {
  if (connectionState === 'checking') return 'Loading…'
  if (connectionState === 'unavailable') return 'Could not be loaded'
  return 'Connect Lichess to see your ratings'
}

/** A lost or unavailable session from any of the summary's requests, or null for any other failure. */
function sessionFailure(error: unknown): SessionFailure | null {
  const kind = error instanceof RatingContextRequestError || error instanceof CatalogRequestError ||
      error instanceof CorpusRequestError ? error.failure
    : error instanceof PuzzleRequestError ? error.code
      : null
  return kind === 'not_connected' || kind === 'session_unavailable' ? kind : null
}
