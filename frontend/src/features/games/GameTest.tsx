// Test mode: the game plays itself and stops at each of its puzzles
// (docs/specs/game-test-mode.md, decision 5).
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import styles from './GameTest.module.css'
import { ChessBoard, InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { BoardLayout } from '../../shared/ui/BoardLayout'
import {
  nextGameRunStep,
  requestOwnHint,
  revealOwnPuzzle,
  startGameRun,
  submitOwnMove,
  type GamePuzzle,
  type GameRunResult,
  type OwnAttempt,
} from '../puzzles/ownPuzzleApi'
import { LIST_LABELS, PuzzleRequestError, type TrainingList } from '../puzzles/puzzles'
import type { GameReview, JudgedMove } from './reviewData'
import { moveLabel, titleCase } from './reviewText'
import { WhyBest } from './WhyBest'
import { whyStory } from './whyStory'

/** How long each move of the game stays on the board while it plays itself. */
export const MOVE_MS = 900

type Phase =
  | { kind: 'starting' }
  /** The game plays on to the position at `target`, where the next puzzle starts. */
  | { kind: 'moving'; target: number }
  | { kind: 'loading' }
  | { kind: 'solving'; attempt: OwnAttempt }
  | { kind: 'done'; attempt: OwnAttempt; list: TrainingList; revealed: boolean }
  | { kind: 'finished'; result: GameRunResult; total: number }
  | { kind: 'failed'; text: string }

export function GameTest({
  review,
  header,
  puzzles,
  judged,
  onFinished,
  onExit,
  onSessionFailure,
}: {
  review: GameReview
  /** Names the game, above what the test says. */
  header?: ReactNode
  /** The game's puzzles in move order; at least one. */
  puzzles: GamePuzzle[]
  /** The analyzed moves, which explain the puzzles made from them. */
  judged: JudgedMove[]
  /** Called when a run ends, since a passed one marks the game. */
  onFinished: () => void
  onExit: () => void
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
}) {
  const { game, plies } = review
  const [phase, setPhase] = useState<Phase>({ kind: 'starting' })
  const [runId, setRunId] = useState<number | null>(null)
  const [index, setIndex] = useState(0)
  const [progress, setProgress] = useState({ position: 1, total: puzzles.length })
  /** Moves accepted in the open puzzle, with the replies. */
  const [line, setLine] = useState<string[]>([])
  const [hintSquare, setHintSquare] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** The run's result, known as soon as its last puzzle is done. */
  const [result, setResult] = useState<{ result: GameRunResult; total: number } | null>(null)
  /** The done puzzle's explanation is on the board. */
  const [explaining, setExplaining] = useState(false)
  /** Where the explanation puts its words and buttons, in the left column. */
  const [whyHost, setWhyHost] = useState<HTMLDivElement | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null)

  const failed = (error: unknown) => {
    const code = error instanceof PuzzleRequestError ? error.code : null
    if (code === 'not_connected' || code === 'session_unavailable') onSessionFailure(code)
    if (code === 'no_puzzle_available' || code === 'session_not_found') {
      setRunId(null)
      setPhase({
        kind: 'failed',
        text: code === 'no_puzzle_available'
          ? 'This game has no puzzles left to test. Discarded puzzles are left out.'
          : 'This run ended, for example because another Test mode run was started. Start again to continue.',
      })
      return
    }
    setPhase({
      kind: 'failed',
      text: code === 'attempt_finished'
        ? 'This puzzle was interrupted, for example because another puzzle was started. Try it again.'
        : 'Test mode could not continue. Try again.',
    })
  }

  /** Starts the next puzzle; its Solve Time begins here, so only once the board has reached it. */
  const openNext = async (run: number) => {
    setPhase({ kind: 'loading' })
    setLine([])
    setHintSquare(null)
    setFeedback(null)
    try {
      const step = await nextGameRunStep(run)
      if (step.kind === 'finished') {
        setPhase(step)
        onFinished()
        return
      }
      setIndex(step.attempt.puzzle.sourceGame.ply - 1)
      setProgress({ position: step.position, total: step.total })
      setPhase({ kind: 'solving', attempt: step.attempt })
    } catch (error) {
      failed(error)
    }
  }

  const startRun = async () => {
    setPhase({ kind: 'starting' })
    setIndex(0)
    setResult(null)
    setProgress({ position: 1, total: puzzles.length })
    try {
      setRunId(await startGameRun(game))
      setPhase({ kind: 'moving', target: puzzles[0].ply - 1 })
    } catch (error) {
      failed(error)
    }
  }

  // The ref keeps React's development double-mount from starting a second run.
  const started = useRef(false)
  const startFirst = useEffectEvent(() => void startRun())
  useEffect(() => {
    if (started.current) return
    started.current = true
    startFirst()
  }, [])

  const advance = useEffectEvent((target: number) => {
    if (index < target) setIndex(index + 1)
    else if (runId !== null) void openNext(runId)
  })
  const target = phase.kind === 'moving' ? phase.target : null
  useEffect(() => {
    if (target === null) return
    const timer = window.setTimeout(() => advance(target), index < target ? MOVE_MS : 0)
    return () => window.clearTimeout(timer)
  }, [target, index])

  // Each step replaces the control the owner just used, so focus goes to the step's heading.
  const shown = useRef(phase.kind)
  useEffect(() => {
    if (shown.current !== phase.kind) headingRef.current?.focus()
    shown.current = phase.kind
  }, [phase.kind])

  /** After the last puzzle the result is asked for at once, so a passed run counts even if the page closes. */
  const complete = async (attempt: OwnAttempt, list: TrainingList, revealed: boolean) => {
    setHintSquare(null)
    setFeedback(null)
    setPhase({ kind: 'done', attempt, list, revealed })
    if (runId === null || progress.position < progress.total) return
    try {
      const step = await nextGameRunStep(runId)
      if (step.kind === 'finished') {
        setResult(step)
        onFinished()
      }
    } catch (error) {
      // Continue asks again.
      if (error instanceof PuzzleRequestError && error.code === 'not_connected') onSessionFailure('not_connected')
    }
  }

  const proceed = () => {
    setExplaining(false)
    if (result !== null) {
      setPhase({ kind: 'finished', ...result })
      return
    }
    const next = puzzles[progress.position]
    setLine([])
    if (next !== undefined && next.ply - 1 > index) setPhase({ kind: 'moving', target: next.ply - 1 })
    else if (runId !== null) void openNext(runId)
  }

  const act = async (action: (attempt: OwnAttempt) => Promise<void>) => {
    if (phase.kind !== 'solving') return
    setBusy(true)
    try {
      await action(phase.attempt)
    } catch (error) {
      if (error instanceof PuzzleRequestError && error.code === 'illegal_move') {
        setFeedback('That move is not legal in this position.')
      } else {
        failed(error)
      }
    } finally {
      setBusy(false)
    }
  }

  const move = async (uci: string) => {
    let accepted = false
    await act(async (attempt) => {
      const answer = await submitOwnMove(attempt.attemptId, uci)
      if (answer.outcome === 'wrong') {
        setFeedback('Not the best move. The position is unchanged; try another one.')
        return
      }
      accepted = true
      if (answer.outcome === 'solved') {
        setLine((current) => [...current, uci])
        await complete(attempt, answer.completion.list, false)
        return
      }
      setHintSquare(null)
      setLine((current) => [...current, uci, answer.opponentReply])
      setFeedback(`Correct. ${game.source !== 'import' ? 'Your opponent' : index % 2 === 0 ? 'Black' : 'White'} replied; find the next move.`)
    })
    return accepted
  }
  const hint = () => act(async (attempt) => {
    setHintSquare(await requestOwnHint(attempt.attemptId))
    setFeedback(null)
  })
  const reveal = () => act(async (attempt) => {
    const answer = await revealOwnPuzzle(attempt.attemptId)
    setLine((current) => [...current, ...answer.remainingMoves])
    await complete(attempt, answer.completion.list, true)
  })

  const last = index === 0 ? null : plies[index - 1]
  const attempt = phase.kind === 'solving' || phase.kind === 'done' ? phase.attempt : null
  // The side that solves: the owner's, or in an imported game the side of the puzzle being played
  // or coming next (docs/specs/imported-page.md, decision 7).
  const imported = game.source === 'import'
  const solverPly = phase.kind === 'moving' ? phase.target + 1 : index + 1
  const orientation = !imported ? game.ownerColor : solverPly % 2 === 1 ? 'white' : 'black'
  const side = titleCase(orientation)
  const solved = phase.kind === 'done' ? judged.find((move) => move.ply === phase.attempt.puzzle.sourceGame.ply) : undefined
  const why = solved === undefined ? null : whyStory(solved, plies, imported ? side : 'You')
  return (
    <BoardLayout
      label="Test mode"
      board={why !== null && explaining ? (
        <WhyBest
          story={why}
          orientation={orientation}
          closeLabel="Back to the puzzle"
          wordsHost={whyHost}
          onClose={() => setExplaining(false)}
        />
      ) : attempt === null ? (
        <ChessBoard
          fen={last === null ? review.initialFen : last.fen}
          orientation={orientation}
          label={last === null ? 'Starting position.' : `Position after ${moveLabel(last.ply, last.san)}.`}
          highlight={last?.uci ?? null}
          arrow={null}
        />
      ) : (
        <InteractiveChessBoard
          key={attempt.attemptId}
          fen={attempt.positionFen}
          orientation={orientation}
          label={`Puzzle ${progress.position}: ${side} to move`}
          disabled={busy || phase.kind === 'done'}
          solution={null}
          line={line}
          initialLastMove={attempt.previousMove}
          hintSquare={hintSquare}
          controlsHost={controlsHost}
          latestOnly
          onMove={move}
        />
      )}
      info={(
        <div className={styles.panel}>
          {/* The explanation needs the room in a low window. */}
          {!explaining && header}
          <p className={styles.progress}>
            Test mode · puzzle {Math.min(progress.position, progress.total)} of {progress.total}
          </p>
          <h2 ref={headingRef} tabIndex={-1}>{title(phase, side)}</h2>
          {phase.kind === 'moving' && <p>The game plays on to the next puzzle.</p>}
          {phase.kind === 'solving' && (
            <>
              <p>
                In the game {imported ? side : 'you'} played {moveLabel(index + 1, plies[index].san)}. Find the better move.
                {' '}You can try as often as you like.
              </p>
              <p className={styles.feedback} role="status">
                {hintSquare !== null && <>Hint: move the piece on {hintSquare}. </>}
                {feedback}
              </p>
            </>
          )}
          {phase.kind === 'done' && (
            <p role="status">
              {phase.revealed && 'This puzzle does not count as solved in this run. '}
              {!imported && `Training List: ${LIST_LABELS[phase.list]}.`}
            </p>
          )}
          {phase.kind === 'finished' && (
            <p role="status">
              {phase.result.passed
                ? 'You solved every puzzle in one run. The game now carries the Puzzles solved tag.'
                : `You solved ${phase.result.solved} of ${phase.total}. Solve all of them in one run, without Show solution, to earn the Puzzles solved tag.`}
            </p>
          )}
          {phase.kind === 'done' && <div ref={setWhyHost} className={styles.whyWords} />}
          {phase.kind === 'failed' && <p role="alert">{phase.text}</p>}
        </div>
      )}
      controls={(
        <>
          <div className={styles.actions}>
            {phase.kind === 'moving' && (
              <button type="button" className={styles.secondary} onClick={() => setIndex(phase.target)}>Skip to the puzzle</button>
            )}
            {phase.kind === 'solving' && (
              <>
                <button type="button" className={styles.secondary} disabled={busy || hintSquare !== null} onClick={() => void hint()}>
                  {hintSquare === null ? 'Hint' : 'Hint shown on the board'}
                </button>
                <button type="button" className={styles.secondary} disabled={busy} onClick={() => void reveal()}>Show solution</button>
              </>
            )}
            {phase.kind === 'done' && (
              <>
                <button type="button" className={styles.primary} disabled={busy} onClick={proceed}>Continue</button>
                {why !== null && !explaining && (
                  <button type="button" className={styles.secondary} onClick={() => setExplaining(true)}>Show me why</button>
                )}
              </>
            )}
            {phase.kind === 'finished' && (
              <button type="button" className={styles.secondary} onClick={() => void startRun()}>Run again</button>
            )}
            {phase.kind === 'failed' && (
              <button
                type="button"
                className={styles.secondary}
                onClick={() => void (runId === null ? startRun() : openNext(runId))}
              >
                {runId === null ? 'Start again' : 'Try again'}
              </button>
            )}
            <button type="button" className={phase.kind === 'finished' ? styles.primary : styles.secondary} onClick={onExit}>
              {phase.kind === 'finished' ? 'Back to the review' : 'Leave Test mode'}
            </button>
          </div>
          <div ref={setControlsHost} />
        </>
      )}
    />
  )
}

function title(phase: Phase, side: string) {
  switch (phase.kind) {
    case 'starting': return 'Starting Test mode…'
    case 'moving': return 'The game goes on'
    case 'loading': return 'Opening the puzzle…'
    case 'solving': return `${side} to move`
    case 'done': return phase.revealed ? 'Solution shown' : 'Solved'
    case 'finished': return phase.result.passed ? 'Test passed' : 'Test finished'
    case 'failed': return 'Test mode stopped'
  }
}
