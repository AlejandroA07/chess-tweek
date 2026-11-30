import { useEffect, useRef, useState } from 'react'
import { PuzzlePlayer, reportSessionFailure, type PlayerAttempt, type PlayerSource, type SessionFailure } from './PuzzlePlayer'
import openingStyles from './Openings.module.css'
import styles from './PuzzleTraining.module.css'
import studyStyles from './OpeningStudy.module.css'
import { studyHref, type StudyRoute } from './openingExplorer'
import { formatCount } from './puzzleViews'
import {
  loadVariationPackages,
  nextVariationPuzzle,
  requestPuzzleHint,
  restartVariationPackage,
  revealPuzzle,
  submitPuzzleMove,
  type PuzzleCompletion,
  type VariationPackage,
  type VariationPackages,
  type VariationPhase,
  type VariationSource,
} from './puzzles'

const PHASE_LABELS: Record<VariationPhase, string> = { opening: 'Opening', middlegame: 'Middlegame' }

/** The packages' rating range as the server states it, such as "1800–2199". */
function rangeText(packages: readonly VariationPackage[]) {
  const first = packages[0]
  return first === undefined ? '1800–2199' : `${first.low}–${first.high - 1}`
}

type Load = { kind: 'loading' } | { kind: 'ready'; data: VariationPackages } | { kind: 'failed' }

/** Loads the variation's packages; `reload` asks again, keeping the shown packages meanwhile. */
function usePackages(route: StudyRoute, onSessionFailure: (failure: SessionFailure) => void) {
  const [state, setState] = useState<Load>({ kind: 'loading' })
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    // A reload keeps the cards mounted, so focus stays where the owner left it.
    setState((current) => current.kind === 'ready' ? current : { kind: 'loading' })
    loadVariationPackages(route, controller.signal).then((data) => setState({ kind: 'ready', data }), (error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return
      reportSessionFailure(error, onSessionFailure)
      setState({ kind: 'failed' })
    })
    return () => controller.abort()
  }, [route, reload, onSessionFailure])
  return { state, reload: () => setReload((value) => value + 1) }
}

/**
 * The study page's "Puzzles of this variation" panel: the Opening and Middlegame packages of the
 * variation's opening, rated 1800–2199, hardest first, each remembering the owner's place.
 */
export function VariationPuzzlesPanel({ route, onSessionFailure }: {
  route: StudyRoute
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const { state, reload } = usePackages(route, onSessionFailure)
  const source = state.kind === 'ready' ? state.data.source : null
  return <section className={openingStyles.panel} aria-labelledby="variation-puzzles-title">
    <h2 id="variation-puzzles-title">Puzzles of this variation</h2>
    {state.kind === 'loading' && <p role="status">Looking for puzzles…</p>}
    {state.kind === 'failed' && <div className={openingStyles.notice} role="alert">
      <p>The puzzles could not be loaded.</p>
      <button type="button" onClick={reload}>Try again</button>
    </div>}
    {state.kind === 'ready' && state.data.source === null && <p className={openingStyles.muted}>
      {state.data.opening === null
        ? 'This position has no named opening yet, so there are no puzzles of it.'
        : `The Puzzle Library has no puzzles of ${state.data.opening}. Import the Lichess puzzles in Admin to get them.`}
    </p>}
    {state.kind === 'ready' && source !== null && <>
      <p className={openingStyles.muted}>
        Lichess puzzles from games of {state.data.opening ?? source.name}, rated {rangeText(state.data.packages)},
        hardest first, up to the 1,000 hardest in each package. Mastered puzzles are skipped, your place is saved, and
        every attempt counts in your Training Lists.
        {source.kind === 'opening_family' && state.data.opening !== null && /[:,]/.test(state.data.opening) &&
          ` The library has no puzzles tagged with this variation, so these come from the whole ${source.name} family.`}
      </p>
      <div className={studyStyles.packages}>
        {state.data.packages.map((entry) => <PackageCard key={entry.phase} route={route} source={source}
          entry={entry} onRestarted={reload} onSessionFailure={onSessionFailure} />)}
      </div>
    </>}
  </section>
}

function PackageCard({ route, source, entry, onRestarted, onSessionFailure }: {
  route: StudyRoute
  source: VariationSource
  entry: VariationPackage
  onRestarted: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const label = PHASE_LABELS[entry.phase]
  const id = `variation-package-${entry.phase}`
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const restartRef = useRef<HTMLButtonElement>(null)
  const playRef = useRef<HTMLAnchorElement>(null)
  const wasConfirming = useRef(false)
  const restarted = useRef(false)

  useEffect(() => {
    if (confirming) keepRef.current?.focus()
    else if (wasConfirming.current && !restarted.current) restartRef.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  // After a restart the Restart button is gone, so focus moves to Start once the package reloads.
  useEffect(() => {
    if (restarted.current && entry.progress === null) {
      restarted.current = false
      playRef.current?.focus()
    }
  }, [entry.progress])

  const restart = async () => {
    setBusy(true)
    setError(null)
    try {
      await restartVariationPackage(source, entry.phase)
      restarted.current = true
      setConfirming(false)
      onRestarted()
    } catch (requestError) {
      reportSessionFailure(requestError, onSessionFailure)
      setConfirming(false)
      setError('The package could not be restarted. Your place is unchanged; try again.')
    } finally {
      setBusy(false)
    }
  }

  return <section className={styles.module} aria-labelledby={`${id}-title`}>
    <p className={styles.eyebrow}>Rated {rangeText([entry])}</p>
    <h3 id={`${id}-title`}>{label} <span className={styles.count}>{formatCount(entry.puzzles)}</span></h3>
    <p>{entry.progress === null
      ? 'Not started.'
      : `At puzzle ${formatCount(Math.min(entry.progress.presented, entry.puzzles))} of ${formatCount(entry.puzzles)}. Last rating ${entry.progress.lastRating}.`}</p>
    {entry.puzzles === 0 ? (
      <p className={styles.muted}>No {label.toLowerCase()} puzzles of this opening in this rating range.</p>
    ) : confirming ? (
      <div className={styles.confirm} role="group" aria-labelledby={`${id}-confirm`}>
        <p id={`${id}-confirm`}>
          <strong>Restart the {label} puzzles?</strong> Your place is forgotten and the package starts again from its
          hardest puzzle. Your Training Lists are not changed.
        </p>
        <div className={styles.actions}>
          <button ref={keepRef} className={styles.secondaryButton} type="button" disabled={busy} onClick={() => setConfirming(false)}>
            Keep my place
          </button>
          <button className={styles.dangerButton} type="button" disabled={busy} onClick={() => void restart()}>Restart package</button>
        </div>
      </div>
    ) : (
      <div className={styles.actions}>
        <a ref={playRef} className={styles.primaryLink} href={studyHref({ ...route, puzzles: entry.phase })}
          aria-label={`${entry.progress === null ? 'Start' : 'Continue'} the ${label} puzzles`}>
          {entry.progress === null ? 'Start' : 'Continue'}
        </a>
        {entry.progress !== null && <button ref={restartRef} className={styles.textButton} type="button"
          aria-label={`Restart the ${label} puzzles`} onClick={() => setConfirming(true)}>Restart</button>}
      </div>
    )}
    {error !== null && <p className={styles.error} role="alert">{error}</p>}
  </section>
}

/** Plays one package with the shared Puzzle player; "Back" returns to the variation. */
export function VariationPuzzlePlayer({ route, onSessionFailure }: {
  route: StudyRoute
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const { state, reload } = usePackages(route, onSessionFailure)
  const phase = route.puzzles ?? 'opening'
  const label = PHASE_LABELS[phase]
  const studyLink = studyHref({ ...route, puzzles: null })
  const back = { href: studyLink, label: 'Back to the variation' }

  if (state.kind === 'loading') return <p role="status">Loading the puzzles…</p>
  if (state.kind === 'failed' || state.data.source === null) {
    return <div className={openingStyles.notice} role="alert">
      <p>{state.kind === 'failed' ? 'The puzzles could not be loaded.' : 'This variation has no puzzles.'}</p>
      {state.kind === 'failed' && <button type="button" onClick={reload}>Try again</button>}
      <a href={back.href}>{back.label}</a>
    </div>
  }
  const source = state.data.source
  const player: PlayerSource<PuzzleCompletion> = {
    key: `variation/${source.kind}/${source.key}/${phase}`,
    back: { href: studyLink, label: 'Study this variation' },
    eyebrow: `Puzzles of this variation · ${label}`,
    title: source.name,
    description: `Rated ${rangeText(state.data.packages)}, from the hardest down, skipping Mastered puzzles. Your place is saved after each puzzle.`,
    practice: false,
    nextLabel: 'Next puzzle',
    start: {
      kind: 'single',
      next: async (): Promise<PlayerAttempt> => {
        const step = await nextVariationPuzzle(source, phase)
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
          fact: { label: 'Package', value: `Puzzle ${formatCount(step.progress.presented)} of the ${label} puzzles` },
        }
      },
    },
    emptyText: `You have reached the end of the ${label} puzzles: none is left below your place, apart from Mastered ones. Restart the package from the variation.`,
    endAction: back,
    move: submitPuzzleMove,
    hint: requestPuzzleHint,
    reveal: revealPuzzle,
    completionExtra: (completion) => <>
      <p className={styles.muted}>The board stays open: keep moving pieces to explore. These moves are not checked or saved.</p>
      <a className={styles.externalLink} href={completion.gameUrl} target="_blank" rel="noreferrer">Open the source game on Lichess</a>
    </>,
  }
  return <PuzzlePlayer source={player} onSessionFailure={onSessionFailure} />
}
