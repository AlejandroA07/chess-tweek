import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChessBoard } from '../../shared/chess/ChessBoard'
import { DashboardCards } from '../../shared/ui/DashboardCards'
import styles from './OpeningsPuzzles.module.css'
import { PuzzlePlayer, reportSessionFailure, type PlayerAttempt, type PlayerSource, type SessionFailure } from './PuzzlePlayer'
import puzzleStyles from './PuzzleTraining.module.css'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import {
  loadOpeningsPuzzles,
  loadOpeningsPuzzleVariation,
  nextOpeningsPuzzle,
  restartOpeningsPuzzlePackage,
  type OpeningsPuzzleLine,
  type OpeningsPuzzleOverview,
  type OpeningsPuzzlePackage,
  type OpeningsPuzzlePhase,
  type OpeningsPuzzleVariationDetail,
} from './openingsPuzzlesApi'
import { FeatureRating } from './FeatureRating'
import { formatCount } from './puzzleViews'
import { requestPuzzleHint, revealPuzzle, submitPuzzleMove, type PuzzleCompletion } from './puzzles'

export { OPENINGS_PUZZLES } from '../practice/trainingRoutes'
import { OPENINGS_PUZZLES } from '../practice/trainingRoutes'
import { MY_OPENINGS } from '../openings/openingsRoutes'
const TRAINING_DASHBOARD = '#/training/thinking'

const PHASE_LABELS: Record<OpeningsPuzzlePhase, string> = { opening: 'Opening', middlegame: 'Middlegame' }

/** The page of one variation, or of one of its packages. */
export function openingsPuzzlesHref({ opening, variation }: OpeningsPuzzleLine, phase: OpeningsPuzzlePhase | null = null) {
  const page = `${OPENINGS_PUZZLES}/${encodeURIComponent(opening)}/${encodeURIComponent(variation)}`
  return phase === null ? page : `${page}/${phase}`
}

/** The rating range as the server states it, such as "1600–1999". */
function rangeText(low: number, high: number) {
  return `${low}–${high - 1}`
}

/** "1. d4 d5 2. Nf3 Nf6 3. Bf4": the variation's line, White first, or "Starting position" for none. */
function lineText(detail: OpeningsPuzzleVariationDetail) {
  const moves = detail.startingLine
  if (moves.length === 0) return 'Starting position'
  return moves.map((move, index) => index % 2 === 0 ? `${index / 2 + 1}. ${move.san}` : move.san).join(' ')
}

type Load<T> = { kind: 'loading' } | { kind: 'ready'; data: T } | { kind: 'failed' }

/** Every Openings Puzzles read starts with this key, so a reload refreshes them all. */
const OPENINGS_PUZZLES_QUERY = ['openings-puzzles'] as const

/** How often a page asks again while the index is being prepared after startup. */
const PREPARING_POLL_MS = 2_000

const PREPARING_TEXT = 'Preparing Openings Puzzles from your Puzzle Library. This takes a few seconds.'

/**
 * Loads with `request` under `queryKey`; `reload` asks again for every Openings Puzzles read
 * and keeps what is shown meanwhile. While the answer says the index is being prepared after
 * startup, it asks again every few seconds (docs/specs/platform-upgrade.md, Phase 4, Startup).
 * A failure shows as failed, after a lost session is handed to the shell.
 */
function useLoad<T extends { preparing: boolean }>(
  queryKey: readonly unknown[],
  request: (signal: AbortSignal) => Promise<T>,
  onSessionFailure: (failure: SessionFailure) => void,
) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => request(signal),
    refetchInterval: (current) => current.state.data?.preparing === true ? PREPARING_POLL_MS : false,
  })
  useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, false)
  const state: Load<T> = view.kind === 'error' ? { kind: 'failed' } : view
  const reload = () => void queryClient.invalidateQueries({ queryKey: OPENINGS_PUZZLES_QUERY })
  return { state, reload }
}

/** Loads one variation, for its page and for its packages. */
function useVariationDetail(line: OpeningsPuzzleLine, onSessionFailure: (failure: SessionFailure) => void) {
  return useLoad<OpeningsPuzzleVariationDetail>(
    [...OPENINGS_PUZZLES_QUERY, 'variation', line.opening, line.variation],
    (signal) => loadOpeningsPuzzleVariation(line, signal),
    onSessionFailure,
  )
}

/** A loading line that keeps the way back. */
function Loading({ text, back }: { text: string; back: { href: string; label: string } }) {
  return <div className={styles.page}>
    <Link className={puzzleStyles.backLink} to={routePath(back.href)}>← {back.label}</Link>
    <p role="status">{text}</p>
  </div>
}

function LoadFailure({ what, onRetry, back }: { what: string; onRetry: () => void; back: { href: string; label: string } }) {
  return <div className={styles.notice} role="alert">
    <p>{what} could not be loaded.</p>
    <div className={puzzleStyles.actions}>
      <button className={puzzleStyles.secondaryButton} type="button" onClick={onRetry}>Try again</button>
      <Link className={puzzleStyles.backLink} to={routePath(back.href)}>{back.label}</Link>
    </div>
  </div>
}

/**
 * The Openings Puzzles page: the openings on the owner's cards, each with a card for the whole opening
 * and for every variation saved on it, with its percentage done.
 */
export function OpeningsPuzzlesHome({ onSessionFailure }: { onSessionFailure: (failure: SessionFailure) => void }) {
  const { state, reload } = useLoad<OpeningsPuzzleOverview>([...OPENINGS_PUZZLES_QUERY, 'overview'], loadOpeningsPuzzles, onSessionFailure)
  return <div className={styles.page}>
    <Link className={puzzleStyles.backLink} to={routePath(TRAINING_DASHBOARD)}>← Back to Training dashboard</Link>
    {state.kind === 'loading' && <p role="status">Loading your openings…</p>}
    {state.kind === 'failed' && <LoadFailure what="Openings Puzzles" onRetry={reload}
      back={{ href: TRAINING_DASHBOARD, label: 'Back to Training dashboard' }} />}
    {state.kind === 'ready' && state.data.preparing && <p role="status">{PREPARING_TEXT}</p>}
    {state.kind === 'ready' && !state.data.preparing
      && <FeatureRating feature="openings_puzzles" name="Openings Puzzles" onReady={reload} />}
    {state.kind === 'ready' && !state.data.preparing && state.data.openings.length === 0 && <p>
      You have no openings yet. <Link to={routePath(MY_OPENINGS)}>Add one on My Openings</Link>, and its puzzles are here.
    </p>}
    {state.kind === 'ready' && !state.data.preparing && state.data.openings.map((opening) => {
      const id = `openings-puzzles-${opening.key}`
      return <section key={opening.key} className={styles.opening} aria-labelledby={id}>
        <div className={styles.openingHeading}>
          <h2 id={id}>{opening.name} ({opening.side === 'white' ? 'White' : 'Black'})</h2>
          <p className={styles.percent}>{opening.percentDone}% done</p>
        </div>
        <DashboardCards
          label={`${opening.name} variations`}
          cards={opening.variations.map((variation) => ({
            title: variation.key === opening.key ? 'Whole opening' : variation.name,
            detail: variation.packages.map((entry) => `${PHASE_LABELS[entry.phase]} ${formatCount(entry.puzzles)}`)
              .join(' · '),
            href: openingsPuzzlesHref({ opening: opening.key, variation: variation.key }),
            status: { kind: 'ready', text: `${variation.percentDone}% done` },
          }))}
        />
      </section>
    })}
  </div>
}

/** One variation: its starting position and its two packages. */
export function OpeningsPuzzleVariation({ line, onSessionFailure }: {
  line: OpeningsPuzzleLine
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const { state, reload } = useVariationDetail(line, onSessionFailure)
  const back = { href: OPENINGS_PUZZLES, label: 'Back to Openings Puzzles' }
  if (state.kind === 'loading') return <Loading text="Loading the variation…" back={back} />
  if (state.kind === 'failed') return <LoadFailure what="The variation" onRetry={reload} back={back} />
  const detail = state.data
  return <div className={styles.page}>
    <Link className={puzzleStyles.backLink} to={routePath(back.href)}>← {back.label}</Link>
    <section className={styles.variation} aria-labelledby="openings-puzzle-variation">
      <div className={styles.variationText}>
        <p className={puzzleStyles.eyebrow}>{detail.opening.name} · you play {detail.opening.side}</p>
        <h2 id="openings-puzzle-variation">{detail.variation.name}</h2>
        <p className={styles.line}>{lineText(detail)}</p>
        {!detail.preparing && <p className={styles.percent}>{detail.variation.percentDone}% done</p>}
      </div>
      <div className={styles.smallBoard}>
        <StartingBoard detail={detail} />
      </div>
    </section>
    {detail.preparing
      ? <p role="status">{PREPARING_TEXT}</p>
      : <div className={styles.packages}>
        {detail.variation.packages.map((entry) => <PackageCard key={entry.phase} line={line} detail={detail} entry={entry}
          onRestarted={reload} onSessionFailure={onSessionFailure} />)}
      </div>}
  </div>
}

function StartingBoard({ detail }: { detail: OpeningsPuzzleVariationDetail }) {
  return <ChessBoard
    fen={detail.startingFen}
    orientation={detail.opening.side}
    label={`${detail.variation.name}: the variation's starting position`}
    highlight={detail.startingLine.at(-1)?.uci ?? null}
    arrow={null}
  />
}

function PackageCard({ line, detail, entry, onRestarted, onSessionFailure }: {
  line: OpeningsPuzzleLine
  detail: OpeningsPuzzleVariationDetail
  entry: OpeningsPuzzlePackage
  onRestarted: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const label = PHASE_LABELS[entry.phase]
  const id = `openings-puzzle-package-${entry.phase}`
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const restartRef = useRef<HTMLButtonElement>(null)
  const playRef = useRef<HTMLAnchorElement>(null)
  const wasConfirming = useRef(false)
  const restarted = useRef(false)
  const finished = entry.puzzles > 0 && entry.done >= entry.puzzles

  useEffect(() => {
    if (confirming) keepRef.current?.focus()
    else if (wasConfirming.current && !restarted.current) restartRef.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  // After a restart the Restart button is gone, so focus moves to Start once the package reloads.
  useEffect(() => {
    if (restarted.current && entry.done === 0) {
      restarted.current = false
      playRef.current?.focus()
    }
  }, [entry.done])

  const restart = async () => {
    setBusy(true)
    setError(null)
    try {
      await restartOpeningsPuzzlePackage(line, entry.phase)
      restarted.current = true
      setConfirming(false)
      // The confirmation is gone; focus waits on the package's heading until Start comes back.
      headingRef.current?.focus()
      onRestarted()
    } catch (requestError) {
      reportSessionFailure(requestError, onSessionFailure)
      setConfirming(false)
      setError('The package could not be restarted. Your progress is unchanged; try again.')
    } finally {
      setBusy(false)
    }
  }

  return <section className={puzzleStyles.module} aria-labelledby={`${id}-title`}>
    <p className={puzzleStyles.eyebrow}>Rated {rangeText(detail.low, detail.high)} · easiest first</p>
    <h3 ref={headingRef} id={`${id}-title`} tabIndex={-1}>{label} <span className={puzzleStyles.count}>{formatCount(entry.puzzles)}</span></h3>
    {entry.puzzles === 0 ? (
      <p className={puzzleStyles.muted}>No {label.toLowerCase()} puzzles in this variation in this rating range.</p>
    ) : <>
      <dl className={styles.progress}>
        <div><dt>Done</dt><dd>{entry.percentDone}% ({formatCount(entry.done)} of {formatCount(entry.puzzles)})</dd></div>
        <div><dt>Solved clean</dt><dd>{entry.percentSolvedClean}%</dd></div>
      </dl>
      {confirming ? (
        <div className={puzzleStyles.confirm} role="group" aria-labelledby={`${id}-confirm`}>
          <p id={`${id}-confirm`}>
            <strong>Restart the {label} puzzles?</strong> The package's progress goes back to 0% and it starts again
            from its easiest puzzle. Your Training Lists are not changed.
          </p>
          <div className={puzzleStyles.actions}>
            <button ref={keepRef} className={puzzleStyles.secondaryButton} type="button" disabled={busy}
              onClick={() => setConfirming(false)}>Keep my progress</button>
            <button className={puzzleStyles.dangerButton} type="button" disabled={busy} onClick={() => void restart()}>
              Restart package
            </button>
          </div>
        </div>
      ) : (
        <div className={puzzleStyles.actions}>
          {finished
            ? <p className={puzzleStyles.muted}>Every puzzle of this package is done.</p>
            : <Link ref={playRef} className={puzzleStyles.primaryLink} to={routePath(openingsPuzzlesHref(line, entry.phase))}
              aria-label={`${entry.done === 0 ? 'Start' : 'Continue'} the ${label} puzzles`}>
              {entry.done === 0 ? 'Start' : 'Continue'}
            </Link>}
          {entry.done > 0 && <button ref={restartRef} className={puzzleStyles.textButton} type="button"
            aria-label={`Restart the ${label} puzzles`} onClick={() => setConfirming(true)}>Restart</button>}
        </div>
      )}
    </>}
    {error !== null && <p className={puzzleStyles.error} role="alert">{error}</p>}
  </section>
}

/**
 * Plays one package with the shared Puzzle player, with the variation's starting position on a
 * second board beside it.
 */
export function OpeningsPuzzlePlayer({ line, phase, onSessionFailure }: {
  line: OpeningsPuzzleLine
  phase: OpeningsPuzzlePhase
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const { state, reload } = useVariationDetail(line, onSessionFailure)
  const variationHref = openingsPuzzlesHref(line)
  const back = { href: variationHref, label: 'Back to the variation' }
  if (state.kind === 'loading') return <Loading text="Loading the puzzles…" back={back} />
  if (state.kind === 'failed') return <LoadFailure what="The puzzles" onRetry={reload} back={back} />
  const detail = state.data
  const label = PHASE_LABELS[phase]
  const player: PlayerSource<PuzzleCompletion> = {
    key: `openings-puzzles/${line.opening}/${line.variation}/${phase}`,
    back,
    eyebrow: `${detail.opening.name} · ${label} puzzles`,
    title: detail.variation.name,
    description: `Rated ${rangeText(detail.low, detail.high)}, easiest first, with you to move as ${detail.opening.side}. Every attempt counts in your Training Lists.`,
    practice: false,
    nextLabel: 'Next puzzle',
    start: {
      kind: 'single',
      next: async (): Promise<PlayerAttempt> => {
        const step = await nextOpeningsPuzzle(line, phase)
        const attempt = step.attempt
        return {
          attemptId: attempt.attemptId,
          puzzleId: attempt.puzzleId,
          positionFen: attempt.positionFen,
          lastMove: attempt.setupMove,
          ownerMoves: attempt.ownerMoves,
          fastSolveLimitMillis: attempt.fastSolveLimitMillis,
          currentList: attempt.currentList,
          name: `Puzzle ${attempt.externalId}`,
          detail: `Lichess ${attempt.rating}`,
          discardable: false,
          // The package's percentage is shown live under the solved puzzle; a copy here would go stale.
          fact: {
            label: 'Package',
            value: `Puzzle ${formatCount(step.position)} of ${formatCount(step.progress.puzzles)}`,
          },
        }
      },
    },
    emptyText: `Every ${label.toLowerCase()} puzzle of this variation is done. Restart the package from the variation to play it again.`,
    endAction: back,
    move: submitPuzzleMove,
    hint: requestPuzzleHint,
    reveal: revealPuzzle,
    completionExtra: (completion) => <>
      <PackageProgress line={line} phase={phase} onSessionFailure={onSessionFailure} />
      <p className={puzzleStyles.muted}>The board stays open: keep moving pieces to explore. These moves are not checked or saved.</p>
      <div className={puzzleStyles.actions}>
        <Link className={puzzleStyles.backLink} to={routePath(variationHref)}>Back to the variation</Link>
        <a className={puzzleStyles.externalLink} href={completion.gameUrl} target="_blank" rel="noreferrer">
          Open the source game on Lichess
        </a>
      </div>
    </>,
    aside: <section className={styles.reference} aria-labelledby="variation-starting-position">
      <h3 id="variation-starting-position">Variation starting position</h3>
      <StartingBoard detail={detail} />
      <p className={styles.line}>{lineText(detail)}</p>
    </section>,
  }
  return <PuzzlePlayer source={player} onSessionFailure={onSessionFailure} />
}

/**
 * The package's progress after a finished puzzle, read again from the server, so the percentage
 * moves as soon as the puzzle counts as done.
 */
function PackageProgress({ line, phase, onSessionFailure }: {
  line: OpeningsPuzzleLine
  phase: OpeningsPuzzlePhase
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const { state } = useVariationDetail(line, onSessionFailure)
  if (state.kind !== 'ready') return null
  const entry = state.data.variation.packages.find((candidate) => candidate.phase === phase)
  if (entry === undefined) return null
  return <p className={styles.percent} role="status">
    {PHASE_LABELS[phase]} puzzles: {entry.percentDone}% done ({formatCount(entry.done)} of {formatCount(entry.puzzles)})
  </p>
}
