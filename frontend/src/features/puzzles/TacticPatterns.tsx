import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DashboardCards } from '../../shared/ui/DashboardCards'
import styles from './TacticPatterns.module.css'
import { PuzzlePlayer, reportSessionFailure, type PlayerAttempt, type PlayerSource, type SessionFailure } from './PuzzlePlayer'
import puzzleStyles from './PuzzleTraining.module.css'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import {
  tacticBandRange,
  motifOf,
  TACTIC_MOTIFS,
  loadTacticPatterns,
  loadTacticFamily,
  nextTacticPuzzle,
  restartTacticPackage,
  type TacticBandKey,
  type TacticFamily,
  type TacticFamilyKey,
  type TacticMotifFamilies,
  type TacticPackage,
} from './tacticPatternsApi'
import { FeatureRating } from './FeatureRating'
import { formatCount } from './puzzleViews'
import { requestPuzzleHint, revealPuzzle, submitPuzzleMove, type PuzzleCompletion } from './puzzles'
import { TACTIC_PATTERNS, THINKING_HOME } from '../practice/trainingRoutes'

/** Tactic patterns (docs/specs/pattern-families.md): forks by the forking piece, pins by the pinning piece and what the pin does, skewers by the skewering piece and what it goes through, discovered attacks by the piece behind and whether it gives check. */

/** Each family's name, and the start of the sentence on its page. */
const FAMILIES: Record<TacticFamilyKey, { name: string; about: string }> = {
  knight: { name: 'Knight forks', about: 'Every fork by a knight, whatever it hits and whatever comes before it.' },
  queen: { name: 'Queen forks', about: 'Every fork by a queen, whatever it hits and whatever comes before it.' },
  rook: { name: 'Rook forks', about: 'Every fork by a rook, whatever it hits and whatever comes before it.' },
  bishop: { name: 'Bishop forks', about: 'Every fork by a bishop, whatever it hits and whatever comes before it.' },
  pawn: { name: 'Pawn forks', about: 'Every fork by a pawn, whatever it hits and whatever comes before it.' },
  king: { name: 'King forks', about: 'Every fork by the king, whatever it hits and whatever comes before it.' },
  'rook-wins': { name: 'Rook pins that win the piece', about: 'Every pin by a rook that wins the pinned piece, which cannot get away.' },
  'rook-holds': { name: 'Rook pins that hold the piece', about: 'Every pin by a rook that holds the pinned piece, so it cannot take.' },
  'queen-wins': { name: 'Queen pins that win the piece', about: 'Every pin by a queen that wins the pinned piece, which cannot get away.' },
  'queen-holds': { name: 'Queen pins that hold the piece', about: 'Every pin by a queen that holds the pinned piece, so it cannot take.' },
  'bishop-wins': { name: 'Bishop pins that win the piece', about: 'Every pin by a bishop that wins the pinned piece, which cannot get away.' },
  'bishop-holds': { name: 'Bishop pins that hold the piece', about: 'Every pin by a bishop that holds the pinned piece, so it cannot take.' },
  'rook-king': { name: 'Rook skewers through the king', about: 'Every skewer by a rook that checks the king and wins the piece behind it.' },
  'rook-piece': { name: 'Rook skewers through another piece', about: 'Every skewer by a rook that attacks a valuable piece and wins the one behind it.' },
  'queen-king': { name: 'Queen skewers through the king', about: 'Every skewer by a queen that checks the king and wins the piece behind it.' },
  'queen-piece': { name: 'Queen skewers through another piece', about: 'Every skewer by a queen that attacks a valuable piece and wins the one behind it.' },
  'bishop-king': { name: 'Bishop skewers through the king', about: 'Every skewer by a bishop that checks the king and wins the piece behind it.' },
  'bishop-piece': { name: 'Bishop skewers through another piece', about: 'Every skewer by a bishop that attacks a valuable piece and wins the one behind it.' },
  'queen-attack': { name: 'Queen attacks opened by another piece', about: 'Every move that opens a queen’s line, so the queen behind it can take something next.' },
  'queen-check': { name: 'Queen checks uncovered by another piece', about: 'Every move that uncovers a check from the queen behind it.' },
  'rook-attack': { name: 'Rook attacks opened by another piece', about: 'Every move that opens a rook’s line, so the rook behind it can take something next.' },
  'rook-check': { name: 'Rook checks uncovered by another piece', about: 'Every move that uncovers a check from the rook behind it.' },
  'bishop-attack': { name: 'Bishop attacks opened by another piece', about: 'Every move that opens a bishop’s line, so the bishop behind it can take something next.' },
  'bishop-check': { name: 'Bishop checks uncovered by another piece', about: 'Every move that uncovers a check from the bishop behind it.' },
}

/** The page of one family, or of one of its packages. */
export function tacticFamilyHref(family: TacticFamilyKey, band: TacticBandKey | null = null) {
  return band === null ? `${TACTIC_PATTERNS}/${family}` : `${TACTIC_PATTERNS}/${family}/${band}`
}

/** The band as the owner reads it, such as "1500–1699". */
function bandText(entry: { low: number; high: number }) {
  return `${entry.low}–${entry.high - 1}`
}

type Load<T> = { kind: 'loading' } | { kind: 'ready'; data: T } | { kind: 'failed' }

/** Every Tactic patterns read starts with this key, so a reload refreshes them all. */
const TACTIC_PATTERNS_QUERY = ['tactic-patterns'] as const

/**
 * Loads with `request` under `queryKey`; `reload` asks again for every Tactic patterns read and keeps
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
  const reload = () => void queryClient.invalidateQueries({ queryKey: TACTIC_PATTERNS_QUERY })
  return { state, reload }
}

function useFamily(family: TacticFamilyKey, onSessionFailure: (failure: SessionFailure) => void) {
  return useLoad<TacticFamily>(
    [...TACTIC_PATTERNS_QUERY, family],
    (signal) => loadTacticFamily(family, signal),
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

/** The Tactic patterns page: a section per motif, with one card per family, largest first. */
export function TacticPatternsHome({ onSessionFailure }: { onSessionFailure: (failure: SessionFailure) => void }) {
  const { state, reload } = useLoad<TacticMotifFamilies[]>([...TACTIC_PATTERNS_QUERY, 'list'], loadTacticPatterns, onSessionFailure)
  const back = { href: THINKING_HOME, label: 'Back to Training dashboard' }
  return <div className={styles.page}>
    <Link className={puzzleStyles.backLink} to={routePath(back.href)}>← {back.label}</Link>
    {state.kind === 'loading' && <p role="status">Loading the tactic patterns…</p>}
    {state.kind === 'failed' && <LoadFailure what="Tactic patterns" onRetry={reload} back={back} />}
    {state.kind === 'ready' && state.data.length === 0 && <p className={puzzleStyles.muted}>
      No tactic patterns yet. They appear after the Lichess Puzzle database is imported in Settings.
    </p>}
    {state.kind === 'ready' && <FeatureRating feature="tactic_patterns" name="Tactic patterns" onReady={reload} />}
    {state.kind === 'ready' && state.data.map(({ motif, families }) => <section key={motif} className={styles.motif}
      aria-labelledby={`tactic-${motif}`}>
      <h2 id={`tactic-${motif}`}>{TACTIC_MOTIFS[motif].title}</h2>
      <DashboardCards label={TACTIC_MOTIFS[motif].title} cards={families.map((family) => ({
        title: FAMILIES[family.key].name,
        detail: family.packages.map((entry) => `${bandText(entry)} ${formatCount(entry.puzzles)}`).join(' · '),
        href: tacticFamilyHref(family.key),
        status: { kind: 'ready', text: `${formatCount(family.puzzles)} puzzles` },
      }))} />
    </section>)}
  </div>
}

/** One family: a package card per shown band. */
export function TacticFamilyPage({ family, onSessionFailure }: {
  family: TacticFamilyKey
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const { state, reload } = useFamily(family, onSessionFailure)
  const back = { href: TACTIC_PATTERNS, label: 'Back to Tactic patterns' }
  if (state.kind === 'loading') return <Loading text="Loading the family…" back={back} />
  if (state.kind === 'failed') return <LoadFailure what="The family" onRetry={reload} back={back} />
  return <div className={styles.page}>
    <Link className={puzzleStyles.backLink} to={routePath(back.href)}>← {back.label}</Link>
    <section className={styles.family} aria-labelledby="tactic-family-title">
      <h2 id="tactic-family-title">{FAMILIES[family].name}</h2>
      <p className={puzzleStyles.muted}>
        {FAMILIES[family].about} Each package starts with the fewest pieces on the board.
      </p>
    </section>
    <div className={styles.packages}>
      {state.data.packages.map((entry) => <PackageCard key={entry.key} family={family} entry={entry}
        onRestarted={reload} onSessionFailure={onSessionFailure} />)}
    </div>
  </div>
}

function PackageCard({ family, entry, onRestarted, onSessionFailure }: {
  family: TacticFamilyKey
  entry: TacticPackage
  onRestarted: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const band = bandText(entry)
  const name = `${band} ${FAMILIES[family].name.toLowerCase()}`
  const id = `tactic-package-${entry.key}`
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
      await restartTacticPackage(family, entry.key)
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
        <Link ref={playRef} className={puzzleStyles.primaryLink} to={routePath(tacticFamilyHref(family, entry.key))}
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
export function TacticFamilyPlayer({ family, band, onSessionFailure }: {
  family: TacticFamilyKey
  band: TacticBandKey
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const { state, reload } = useFamily(family, onSessionFailure)
  const name = FAMILIES[family].name
  const back = { href: tacticFamilyHref(family), label: `Back to ${name}` }
  if (state.kind === 'loading') return <Loading text="Loading the puzzles…" back={back} />
  if (state.kind === 'failed') return <LoadFailure what="The puzzles" onRetry={reload} back={back} />
  const entry = state.data.packages.find((candidate) => candidate.key === band)
  const range = bandText(tacticBandRange(band))
  const ended = `No puzzle is left after your place in this package. Restart it from ${name} to play it again.`
  const player: PlayerSource<PuzzleCompletion> = {
    key: `tactic-patterns/${family}/${band}`,
    back,
    eyebrow: `Tactic patterns · ${range}`,
    title: name,
    description: 'Fewest pieces on the board first, then the shorter solution, then the lower rating. Every attempt counts in your Training Lists.',
    practice: false,
    nextLabel: `Next ${TACTIC_MOTIFS[motifOf(family)].one}`,
    start: {
      kind: 'single',
      next: async (): Promise<PlayerAttempt> => {
        const step = await nextTacticPuzzle(family, band)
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
