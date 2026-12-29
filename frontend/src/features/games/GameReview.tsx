import { useCallback, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import styles from './GameReview.module.css'
import { failureView } from '../../shared/api/queryView'
import { storeResult } from '../../shared/api/queryClient'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { GameAnalysisPanel } from './GameAnalysisPanel'
import { jobGame, type AnalysisPerspective } from './analysis'
import { gameKey, type GameRef } from './gameRef'
import { prepareGamePuzzles } from '../puzzles/ownPuzzleApi'
import { PuzzleRequestError } from '../puzzles/puzzles'
import { loadMoveNotes, type MoveNote } from './moveNotes'
import { importKey, loadImport, loadImportedGame, ImportRequestError } from '../imported/importApi'
import { IMPORTED } from '../imported/importedRoutes'
import { routePath } from '../../shared/ui/routePath'
import { ENGINE_QUERY, requestEngineStatus } from '../admin/engine'
import { GameTest } from './GameTest'
import { ReviewRequestError, requestRepertoireCheck, requestReview, type GameReview as Review, type ReviewFailure, type ReviewSide } from './reviewData'
import { useGameAnalysis } from './useGameAnalysis'
import { BackLink, ReviewHeader, useBackTarget } from './GameReviewSummary'
import { ReviewWorkspace } from './GameReviewWorkspace'

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; review: Review }
  | { kind: 'failed'; failure: Exclude<ReviewFailure, 'not_connected'> }

/** Hands a lost session to the shell and returns null; returns any other failure. */
function reviewFailure(
  error: unknown,
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void,
): Exclude<ReviewFailure, 'not_connected'> | null {
  const failure = error instanceof ReviewRequestError ? error.failure : 'review_unavailable'
  if (failure === 'not_connected') {
    onSessionFailure('not_connected')
    return null
  }
  return failure
}

/** Reports a session lost while reading something the view can do without. */
function reportLostSession(error: unknown, report: (failure: 'not_connected') => void) {
  if ((error instanceof ReviewRequestError && error.failure === 'not_connected') ||
      (error instanceof ImportRequestError && error.code === 'not_connected') ||
      (error instanceof PuzzleRequestError && error.code === 'not_connected')) {
    report('not_connected')
  }
}

/**
 * One stored game: board, moves, evaluation progression, and one analyzed side's findings.
 * {@code initialPly}, from an Own Puzzle's source link, opens My Moves at that move with its
 * finding in view.
 */
export function GameReview({
  game,
  initialPly = null,
  onSessionFailure,
}: {
  game: GameRef
  initialPly?: number | null
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
}) {
  const { source, id } = game
  const [side, setSide] = useState<ReviewSide | null>(initialPly === null ? null : 'my_moves')
  // Applied once, when the first review arrives; later reloads keep the owner's position.
  const [pendingPly, setPendingPly] = useState<number | null>(initialPly)
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [focusedPly, setFocusedPly] = useState<number | null>(null)
  const boardPanel = useRef<HTMLDivElement | null>(null)
  const lastPerspective = useRef<AnalysisPerspective>('my_moves')

  // Another side keeps the shown review until its own arrives.
  const reviewQuery = useQuery({
    queryKey: ['review', source, id, side],
    queryFn: ({ signal }) => requestReview({ source, id }, side, signal),
    placeholderData: keepPreviousData,
  })
  const failure = useReadFailure(reviewQuery, reviewFailure, onSessionFailure, ignoreFailure)
  const view = failureView(reviewQuery, failure)
  const state: LoadState = view.kind === 'ready' ? { kind: 'ready', review: view.data } : view
  const queryClient = useQueryClient()
  // An analysis or a passed Test mode run changes both sides' reviews.
  const reload = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: ['review', source, id] }),
    [queryClient, source, id],
  )
  const analysis = useGameAnalysis({ enabled: true, onCompleted: reload, onSessionFailure })

  // A review the built-in Stockfish made can be made again once the Mac's own works.
  const browserMade = reviewQuery.data?.myMoves?.browserMade === true || reviewQuery.data?.opponentMoves?.browserMade === true
  const engineQuery = useQuery({
    queryKey: ENGINE_QUERY,
    queryFn: ({ signal }) => requestEngineStatus(signal),
    enabled: browserMade,
  })
  const nativeWorks = engineQuery.data !== undefined && !engineQuery.data.browserStandsIn
    && (engineQuery.data.state === 'ready' || engineQuery.data.state === 'not_checked')

  const [testing, setTesting] = useState(false)
  const navigate = useNavigate()
  // An imported game's players and its import, which the catalog does not keep.
  const isImport = source === 'import'
  const importedQuery = useQuery({
    queryKey: ['imports', 'game', id],
    queryFn: ({ signal }) => loadImportedGame(id, signal),
    enabled: isImport,
  })
  useReadFailure(importedQuery, reportLostSession, onSessionFailure, ignoreFailure)
  const imported = importedQuery.data ?? null
  const back = useBackTarget(source, imported)

  // The other side's analysis completes the move-by-move view; the page works without it.
  const loaded = reviewQuery.isPlaceholderData ? null : reviewQuery.data ?? null
  const otherSide: ReviewSide = loaded?.selected?.side === 'my_moves' ? 'opponent_moves' : 'my_moves'
  const otherQuery = useQuery({
    queryKey: ['review', source, id, otherSide],
    queryFn: ({ signal }) => requestReview({ source, id }, otherSide, signal),
    enabled: loaded !== null && loaded.selected !== null && loaded.myMoves !== null && loaded.opponentMoves !== null,
  })
  useReadFailure(otherQuery, reportLostSession, onSessionFailure, ignoreFailure)

  // Notes and repertoires are about the owner's own moves, which an imported game has none of.
  const notesKey = ['review-notes', source, id]
  const replayable = loaded !== null && loaded.plies.length > 0
  const notesQuery = useQuery({
    queryKey: notesKey,
    queryFn: ({ signal }) => loadMoveNotes({ source, id }, signal),
    enabled: replayable && !isImport,
  })
  useReadFailure(notesQuery, reportLostSession, onSessionFailure, ignoreFailure)
  const repertoireQuery = useQuery({
    queryKey: ['repertoire-check', source, id],
    queryFn: ({ signal }) => requestRepertoireCheck({ source, id }, signal),
    enabled: replayable && !isImport,
  })
  useReadFailure(repertoireQuery, reportLostSession, onSessionFailure, ignoreFailure)
  // Asking makes the puzzles of a game that was analyzed before it had any.
  // An imported game has puzzles of both sides, so either side's analysis gives it some.
  const ownAnalysis = reviewQuery.data?.myMoves?.id ?? null
  const otherAnalysis = isImport ? reviewQuery.data?.opponentMoves?.id ?? null : null
  const analysisId = otherAnalysis === null ? ownAnalysis : `${ownAnalysis ?? ''}/${otherAnalysis}`
  const puzzlesQuery = useQuery({
    queryKey: ['own-puzzles', 'game', source, id, analysisId],
    queryFn: () => prepareGamePuzzles({ source, id }),
    enabled: analysisId !== null,
  })
  useReadFailure(puzzlesQuery, reportLostSession, onSessionFailure, ignoreFailure)

  // Each review that arrives places the board: at the pending move the first time, and
  // otherwise kept within the game.
  const arrived = reviewQuery.isPlaceholderData ? undefined : reviewQuery.data
  const [placedFor, setPlacedFor] = useState<Review | undefined>(undefined)
  if (arrived !== undefined && arrived !== placedFor) {
    setPlacedFor(arrived)
    if (pendingPly !== null) setPendingPly(null)
    if (pendingPly !== null && pendingPly <= arrived.plies.length) {
      // As when a finding is chosen: the position after the move, with the move marked.
      const finding = arrived.selected?.moves.some((move) => move.ply === pendingPly && move.label !== 'none')
      setIndex(pendingPly)
      setFocusedPly(finding ? pendingPly : null)
    } else if (index > arrived.plies.length) {
      setIndex(arrived.plies.length)
    }
  }

  /** Goes back to where the game was listed; deleting an import's last entry deletes the import too. */
  const leaveDeleted = async () => {
    let to = back.to
    if (imported !== null) {
      const { importId } = imported
      try {
        await queryClient.fetchQuery({ queryKey: importKey(importId), queryFn: ({ signal }) => loadImport(importId, signal) })
      } catch {
        to = routePath(IMPORTED)
      }
    }
    await navigate(to, { state: back.state, replace: true })
  }

  if (state.kind === 'loading') {
    return (
      <section className={styles.notice} aria-live="polite" aria-busy="true">
        <BackLink source={source} imported={imported} />
        <h2>Loading game review…</h2>
      </section>
    )
  }

  if (state.kind === 'failed') {
    return <ReviewFailureNotice source={source} failure={state.failure} onRetry={reload} />
  }

  const { review } = state
  if (testing && puzzlesQuery.data !== undefined && puzzlesQuery.data.length > 0) {
    return (
      <div className={styles.review}>
        <ReviewHeader review={review} imported={imported} />
        <GameTest
          review={review}
          puzzles={puzzlesQuery.data}
          judged={[...review.selected?.moves ?? [], ...otherQuery.data?.selected?.moves ?? []]}
          onFinished={reload}
          onExit={() => setTesting(false)}
          onSessionFailure={onSessionFailure}
        />
      </div>
    )
  }
  return (
    <ReviewWorkspace
      review={review}
      imported={imported}
      other={otherQuery.data?.selected ?? null}
      notes={notesQuery.data ?? null}
      repertoire={repertoireQuery.data}
      puzzles={puzzlesQuery.data?.length ?? null}
      index={index}
      onIndexChange={(next) => {
        setIndex(next)
        setFocusedPly(null)
      }}
      flipped={flipped}
      onFlip={() => setFlipped((value) => !value)}
      focusedPly={focusedPly}
      onViewFinding={(move) => {
        // The board shows the position after the mistake, with the played move marked.
        setIndex(move.ply)
        setFocusedPly(move.ply)
      }}
      onSelectSide={(next) => {
        setSide(next)
        setFocusedPly(null)
      }}
      boardPanel={boardPanel}
      onSessionFailure={onSessionFailure}
      analysisPanel={(
        <GameAnalysisPanel
          job={analysis.job === null || gameKey(jobGame(analysis.job)) === gameKey(review.game) ? analysis.job : null}
          opponentName={review.game.opponent.name}
          starting={analysis.starting}
          canceling={analysis.canceling}
          startFailure={analysis.startFailure}
          onCancel={analysis.cancel}
          onRetry={() => analysis.start(review.game, lastPerspective.current)}
          onDismiss={analysis.dismiss}
        />
      )}
      analysisLocked={analysis.starting || analysis.job?.state === 'running'}
      onAnalyze={(perspective) => {
        lastPerspective.current = perspective
        if (perspective !== 'both') setSide(perspective)
        analysis.start(review.game, perspective)
      }}
      canRedo={nativeWorks}
      onTest={() => setTesting(true)}
      onNoteSaving={(note) => void storeResult<MoveNote[]>(queryClient, notesKey, (current) =>
        [...(current ?? []).filter((item) => item.ply !== note.ply), note].sort((a, b) => a.ply - b.ply))}
      onDeleted={() => void leaveDeleted()}
    />
  )
}

function ReviewFailureNotice({
  source,
  failure,
  onRetry,
}: {
  source: GameRef['source']
  failure: Exclude<ReviewFailure, 'not_connected'>
  onRetry: () => void
}) {
  const messages: Record<typeof failure, { title: string; text: string; retry: boolean }> = {
    game_not_found: {
      title: 'This game is not stored',
      text: 'It may have been removed, or the link is wrong. Go back to choose another game.',
      retry: false,
    },
    session_unavailable: {
      title: 'The Lichess session could not be checked',
      text: 'Your local data is safe. Check your connection and try again.',
      retry: true,
    },
    review_unavailable: {
      title: 'This review could not be loaded',
      text: 'The stored analysis could not be read. Try again.',
      retry: true,
    },
  }
  const message = messages[failure]
  return (
    <section className={styles.notice} role="alert">
      <BackLink source={source} />
      <h2>{message.title}</h2>
      <p>{message.text}</p>
      {message.retry && (
        <button className={styles.secondaryButton} type="button" onClick={onRetry}>Try again</button>
      )}
    </section>
  )
}
