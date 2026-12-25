import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DashboardCards } from '../../shared/ui/DashboardCards'
import styles from './ForkFamilies.module.css'
import { PuzzlePlayer, reportSessionFailure, type PlayerAttempt, type PlayerSource, type SessionFailure } from './PuzzlePlayer'
import puzzleStyles from './PuzzleTraining.module.css'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import {
  forkBandRange,
  loadForkFamilies,
  loadForkFamily,
  nextForkPuzzle,
  restartForkPackage,
  type ForkBandKey,
  type ForkFamily,
  type ForkFamilyKey,
  type ForkPackage,
} from './forkFamiliesApi'
import { formatCount } from './puzzleViews'
import { requestPuzzleHint, revealPuzzle, submitPuzzleMove, type PuzzleCompletion } from './puzzles'
import { TACTIC_PATTERNS, THINKING_HOME } from '../practice/trainingRoutes'

/** Tactic patterns (Stage 9B, docs/specs/pattern-families.md): for forks, one family per forking piece. */

/** Each family's name, and its piece in a sentence ("Every fork by a knight…"). */
const FAMILIES: Record<ForkFamilyKey, { name: string; piece: string }> = {
  knight: { name: 'Knight forks', piece: 'a knight' },
  queen: { name: 'Queen forks', piece: 'a queen' },
  rook: { name: 'Rook forks', piece: 'a rook' },
  bishop: { name: 'Bishop forks', piece: 'a bishop' },
  pawn: { name: 'Pawn forks', piece: 'a pawn' },
  king: { name: 'King forks', piece: 'the king' },
}

/** The page of one family, or of one of its packages. */
export function forkFamilyHref(family: ForkFamilyKey, band: ForkBandKey | null = null) {
  return band === null ? `${TACTIC_PATTERNS}/${family}` : `${TACTIC_PATTERNS}/${family}/${band}`
}

/** The band as the owner reads it, such as "1500–1699". */
function bandText(entry: { low: number; high: number }) {
  return `${entry.low}–${entry.high - 1}`
}

type Load<T> = { kind: 'loading' } | { kind: 'ready'; data: T } | { kind: 'failed' }

/** Every Fork families read starts with this key, so a reload refreshes them all. */
const FORK_FAMILIES_QUERY = ['fork-families'] as const

/**
 * Loads with `request` under `queryKey`; `reload` asks again for every Fork families read and keeps
 * what is shown meanwhile. A failure shows as failed, after a lost session is handed to the shell.
 */
function useLoad<T>(
  queryKey: readonly unknown[],
  request: (signal: AbortSignal) => Promise<T>,
  onSessionFailure: (failure: SessionFailure) => void,
) {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey, queryFn: ({ signal }) => request(signal) })
  useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, false)
  const state: Load<T> = view.kind === 'error' ? { kind: 'failed' } : view
  const reload = () => void queryClient.invalidateQueries({ queryKey: FORK_FAMILIES_QUERY })
  return { state, reload }
}

function useFamily(family: ForkFamilyKey, onSessionFailure: (failure: SessionFailure) => void) {
  return useLoad<ForkFamily>(
    [...FORK_FAMILIES_QUERY, family],
    (signal) => loadForkFamily(family, signal),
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

/** The Tactic patterns page: one card per forking piece, largest first. */
export function ForkFamiliesHome({ onSessionFailure }: { onSessionFailure: (failure: SessionFailure) => void }) {
  const { state, reload } = useLoad<ForkFamily[]>([...FORK_FAMILIES_QUERY, 'list'], loadForkFamilies, onSessionFailure)
  const back = { href: THINKING_HOME, label: 'Back to Training dashboard' }
  return <div className={styles.page}>
    <Link className={puzzleStyles.backLink} to={routePath(back.href)}>← {back.label}</Link>
    {state.kind === 'loading' && <p role="status">Loading the tactic patterns…</p>}
    {state.kind === 'failed' && <LoadFailure what="Tactic patterns" onRetry={reload} back={back} />}
    {state.kind === 'ready' && state.data.length === 0 && <p className={puzzleStyles.muted}>
      No tactic patterns yet. They appear after the Lichess Puzzle database is imported in Settings.
    </p>}
    {state.kind === 'ready' && state.data.length > 0 && <DashboardCards
      label="Tactic patterns"
      disconnectedText="Connect Lichess to see your progress"
      cards={state.data.map((family) => ({
        title: FAMILIES[family.key].name,
        detail: family.packages.map((entry) => `${bandText(entry)} ${formatCount(entry.puzzles)}`).join(' · '),
        href: forkFamilyHref(family.key),
        status: { kind: 'ready', text: `${formatCount(family.puzzles)} puzzles` },
      }))}
    />}
  </div>
}

/** One family: a package card per shown band. */
export function ForkFamilyPage({ family, onSessionFailure }: {
  family: ForkFamilyKey
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const { state, reload } = useFamily(family, onSessionFailure)
  const back = { href: TACTIC_PATTERNS, label: 'Back to Tactic patterns' }
  if (state.kind === 'loading') return <Loading text="Loading the family…" back={back} />
  if (state.kind === 'failed') return <LoadFailure what="The family" onRetry={reload} back={back} />
  return <div className={styles.page}>
    <Link className={puzzleStyles.backLink} to={routePath(back.href)}>← {back.label}</Link>
    <section className={styles.family} aria-labelledby="fork-family-title">
      <h2 id="fork-family-title">{FAMILIES[family].name}</h2>
      <p className={puzzleStyles.muted}>
        Every fork by {FAMILIES[family].piece}, whatever it hits and whatever comes before it. Each package starts with the
        fewest pieces on the board.
      </p>
    </section>
    <div className={styles.packages}>
      {state.data.packages.map((entry) => <PackageCard key={entry.key} family={family} entry={entry}
        onRestarted={reload} onSessionFailure={onSessionFailure} />)}
    </div>
  </div>
}

function PackageCard({ family, entry, onRestarted, onSessionFailure }: {
  family: ForkFamilyKey
  entry: ForkPackage
  onRestarted: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const band = bandText(entry)
  const name = `${band} ${FAMILIES[family].name.toLowerCase()}`
  const id = `fork-package-${entry.key}`
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const restartRef = useRef<HTMLButtonElement>(null)
  const playRef = useRef<HTMLAnchorElement>(null)
  const wasConfirming = useRef(false)
  const restarted = useRef(false)
  const started = entry.place !== null

  useEffect(() => {
    if (confirming) keepRef.current?.focus()
    else if (wasConfirming.current && !restarted.current) restartRef.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  // After a restart the Restart button is gone, so focus moves to Start once the package reloads.
  useEffect(() => {
    if (restarted.current && !started) {
      restarted.current = false
      playRef.current?.focus()
    }
  }, [started])

  const restart = async () => {
    setBusy(true)
    setError(null)
    try {
      await restartForkPackage(family, entry.key)
      restarted.current = true
      setConfirming(false)
      // The confirmation is gone; focus waits on the package's heading until Start comes back.
      headingRef.current?.focus()
      onRestarted()
    } catch (requestError) {
      reportSessionFailure(requestError, onSessionFailure)
      setConfirming(false)
      setError('The package could not be restarted. Your place is unchanged; try again.')
    } finally {
      setBusy(false)
    }
  }

  return <section className={puzzleStyles.module} aria-labelledby={`${id}-title`}>
    <p className={puzzleStyles.eyebrow}>Fewest pieces first</p>
    <h3 ref={headingRef} id={`${id}-title`} tabIndex={-1}>{band} <span className={puzzleStyles.count}>{formatCount(entry.puzzles)}</span></h3>
    <p className={puzzleStyles.muted}>
      {entry.place === null
        ? 'Not started.'
        : `At puzzle ${formatCount(entry.place.presented)} of ${formatCount(entry.puzzles)}. Last rating ${entry.place.lastRating}.`}
    </p>
    {confirming ? (
      <div className={puzzleStyles.confirm} role="group" aria-labelledby={`${id}-confirm`}>
        <p id={`${id}-confirm`}>
          <strong>Restart the {name}?</strong> The package starts again from its first puzzle. Only your place is
          forgotten; your Training Lists are unchanged.
        </p>
        <div className={puzzleStyles.actions}>
          <button ref={keepRef} className={puzzleStyles.secondaryButton} type="button" disabled={busy}
            onClick={() => setConfirming(false)}>Keep my place</button>
          <button className={puzzleStyles.dangerButton} type="button" disabled={busy} onClick={() => void restart()}>
            Restart package
          </button>
        </div>
      </div>
    ) : (
      <div className={puzzleStyles.actions}>
        <Link ref={playRef} className={puzzleStyles.primaryLink} to={routePath(forkFamilyHref(family, entry.key))}
          aria-label={`${started ? 'Continue' : 'Start'} the ${name}`}>
          {started ? 'Continue' : 'Start'}
        </Link>
        {started && <button ref={restartRef} className={puzzleStyles.textButton} type="button"
          aria-label={`Restart the ${name}`} onClick={() => setConfirming(true)}>Restart</button>}
      </div>
    )}
    {error !== null && <p className={puzzleStyles.error} role="alert">{error}</p>}
  </section>
}

/** Plays one package with the shared Puzzle player, its place beside the board. */
export function ForkFamilyPlayer({ family, band, onSessionFailure }: {
  family: ForkFamilyKey
  band: ForkBandKey
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const { state, reload } = useFamily(family, onSessionFailure)
  const name = FAMILIES[family].name
  const back = { href: forkFamilyHref(family), label: `Back to ${name}` }
  if (state.kind === 'loading') return <Loading text="Loading the puzzles…" back={back} />
  if (state.kind === 'failed') return <LoadFailure what="The puzzles" onRetry={reload} back={back} />
  const entry = state.data.packages.find((candidate) => candidate.key === band)
  const range = bandText(forkBandRange(band))
  const ended = `No puzzle is left after your place in this package. Restart it from ${name} to play it again.`
  const player: PlayerSource<PuzzleCompletion> = {
    key: `fork-families/${family}/${band}`,
    back,
    eyebrow: `Tactic patterns · ${range}`,
    title: name,
    description: 'Fewest pieces on the board first, then the shorter solution, then the lower rating. Every attempt counts in your Training Lists.',
    practice: false,
    nextLabel: 'Next fork',
    start: {
      kind: 'single',
      next: async (): Promise<PlayerAttempt> => {
        const step = await nextForkPuzzle(family, band)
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
          fact: {
            label: 'Package',
            value: entry === undefined
              ? `Puzzle ${formatCount(step.place.presented)}`
              : `Puzzle ${formatCount(step.place.presented)} of ${formatCount(entry.puzzles)}`,
          },
        }
      },
    },
    emptyText: ended,
    completeText: ended,
    endAction: back,
    move: submitPuzzleMove,
    hint: requestPuzzleHint,
    reveal: revealPuzzle,
    completionExtra: (completion) => <>
      <p className={puzzleStyles.muted}>The board stays open: keep moving pieces to explore. These moves are not checked or saved.</p>
      <div className={puzzleStyles.actions}>
        <Link className={puzzleStyles.backLink} to={routePath(back.href)}>{back.label}</Link>
        <a className={puzzleStyles.externalLink} href={completion.gameUrl} target="_blank" rel="noreferrer">
          Open the source game on Lichess
        </a>
      </div>
    </>,
  }
  return <PuzzlePlayer source={player} onSessionFailure={onSessionFailure} />
}
