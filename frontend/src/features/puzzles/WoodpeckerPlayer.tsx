import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link } from 'react-router'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { BoardLayout } from '../../shared/ui/BoardLayout'
import { routePath } from '../../shared/ui/routePath'
import { WOODPECKER } from '../practice/trainingRoutes'
import { reportSessionFailure, type SessionFailure } from './PuzzlePlayer'
import puzzleStyles from './PuzzleTraining.module.css'
import { PuzzleRequestError } from './puzzles'
import styles from './Woodpecker.module.css'
import {
  loadWoodpecker,
  openWoodpeckerPuzzle,
  pauseWoodpecker,
  playWoodpeckerMove,
  showWoodpeckerSolution,
  type WoodpeckerAttempt,
  type WoodpeckerKind,
  type WoodpeckerResult,
  type WoodpeckerStep,
} from './woodpeckerApi'
import { solvingTime, WOODPECKER_KINDS } from './woodpeckerText'

type Phase =
  | { kind: 'loading' }
  | { kind: 'playing'; attempt: WoodpeckerAttempt }
  | { kind: 'paused'; attempt: WoodpeckerAttempt }
  | { kind: 'done'; attempt: WoodpeckerAttempt; solved: boolean; result: WoodpeckerResult }
  /** The set has no puzzle to solve now. */
  | { kind: 'over' }
  | { kind: 'failed'; text: string }

/**
 * Solves one set's puzzles in their order (docs/specs/woodpecker-method.md, "Solving"). It says
 * nothing about a puzzle before its end: no theme, rating, opening, number of moves or hint.
 */
export function WoodpeckerPlayer({ kind, onSessionFailure }: {
  kind: WoodpeckerKind
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  const [line, setLine] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null)
  const setId = useRef<number | null>(null)
  const { name } = WOODPECKER_KINDS[kind]

  const openNext = async () => {
    setPhase({ kind: 'loading' })
    setLine([])
    setFeedback(null)
    setError(null)
    try {
      if (setId.current === null) {
        const set = (await loadWoodpecker()).kinds.find((entry) => entry.kind === kind)?.current ?? null
        if (set === null || set.status !== 'solving') {
          setPhase({ kind: 'over' })
          return
        }
        setId.current = set.id
      }
      setPhase({ kind: 'playing', attempt: await openWoodpeckerPuzzle(setId.current) })
    } catch (requestError) {
      reportSessionFailure(requestError, onSessionFailure)
      const code = requestError instanceof PuzzleRequestError ? requestError.code : null
      setPhase(code === 'session_complete' || code === 'session_not_found'
        ? { kind: 'over' }
        : { kind: 'failed', text: 'The puzzle could not be opened. Try again.' })
    }
  }

  // The ref keeps React's development double-mount from opening the puzzle twice.
  const opened = useRef(false)
  const openFirst = useEffectEvent(() => void openNext())
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    openFirst()
  }, [])

  // Keep focus on the content that replaced the control the owner just used.
  const titleRef = useRef<HTMLHeadingElement>(null)
  const statusRef = useRef<HTMLDivElement>(null)
  const resumeRef = useRef<HTMLButtonElement>(null)
  const overRef = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (phase.kind === 'playing') titleRef.current?.focus()
    else if (phase.kind === 'done') statusRef.current?.focus()
    else if (phase.kind === 'paused') resumeRef.current?.focus()
    else if (phase.kind === 'over') overRef.current?.focus()
  }, [phase.kind])

  const failed = (requestError: unknown) => {
    reportSessionFailure(requestError, onSessionFailure)
    if (requestError instanceof PuzzleRequestError && requestError.code === 'attempt_finished') {
      setPhase({ kind: 'failed', text: 'This puzzle was closed, for example because it was opened in another window.' })
      return
    }
    setError(requestError instanceof PuzzleRequestError && requestError.code === 'illegal_move'
      ? 'That move is not legal in this position.'
      : 'That action could not be completed. Try again.')
  }

  /** Runs one request for the open puzzle; false when it failed. */
  const run = async (request: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await request()
      return true
    } catch (requestError) {
      failed(requestError)
      return false
    } finally {
      setBusy(false)
    }
  }

  const finish = (attempt: WoodpeckerAttempt, step: WoodpeckerStep & { kind: 'done' }) => {
    setFeedback(null)
    setLine((current) => [...current, ...step.result.remainingMoves])
    setPhase({ kind: 'done', attempt, solved: step.solved, result: step.result })
  }

  const move = async (uci: string) => {
    // After the end the board stays open to look around; nothing is sent.
    if (phase.kind === 'done') return true
    if (phase.kind !== 'playing') return false
    const { attempt } = phase
    let accepted = false
    await run(async () => {
      const step = await playWoodpeckerMove(attempt.attemptId, uci)
      if (step.kind === 'correct') {
        accepted = true
        setLine((current) => [...current, uci, step.opponentReply])
        setFeedback('Correct. Your opponent replied; find the next move.')
        return
      }
      accepted = step.solved
      if (step.solved) setLine((current) => [...current, uci])
      finish(attempt, step)
    })
    return accepted
  }

  const giveUp = (attempt: WoodpeckerAttempt) => run(async () => {
    const step = await showWoodpeckerSolution(attempt.attemptId)
    if (step.kind === 'done') finish(attempt, step)
  })

  const pause = (attempt: WoodpeckerAttempt, paused: boolean) => run(async () => {
    await pauseWoodpecker(attempt.attemptId, paused)
    setPhase({ kind: paused ? 'paused' : 'playing', attempt })
  })

  const attempt = 'attempt' in phase ? phase.attempt : null
  const side = attempt?.positionFen.split(' ')[1] === 'b' ? 'black' : 'white'

  const back = <>
    <Link className={puzzleStyles.backLink} to={routePath(WOODPECKER)}>← Back to Woodpecker</Link>
    <h2 className={puzzleStyles.visuallyHidden}>{name}</h2>
  </>

  // The layout stays while the next puzzle loads, so nothing around the board jumps.
  if (attempt === null) {
    return <BoardLayout
      label={name}
      board={null}
      info={<>
        {back}
        {phase.kind === 'loading' && <p role="status">Loading the puzzle…</p>}
        {phase.kind === 'over' &&
          <p role="status">There is no puzzle to solve in this set now. The Woodpecker page shows what comes next.</p>}
        {phase.kind === 'failed' && <p className={puzzleStyles.error} role="alert">{phase.text}</p>}
      </>}
      controls={<div className={puzzleStyles.playerActions}>
        {phase.kind === 'over' &&
          <Link ref={overRef} className={puzzleStyles.primaryLink} to={routePath(WOODPECKER)}>Go to Woodpecker</Link>}
        {phase.kind === 'failed' && <button className={puzzleStyles.primaryButton} type="button" onClick={() => void openNext()}>
          Open the puzzle again
        </button>}
      </div>}
    />
  }

  return <BoardLayout
    labelledBy="woodpecker-puzzle"
    board={phase.kind === 'paused'
      ? <div className={styles.paused}><p>The board is hidden while you pause.</p></div>
      : <InteractiveChessBoard
          key={attempt.attemptId}
          fen={attempt.positionFen}
          orientation={side}
          label={`Puzzle ${attempt.position}: ${side === 'black' ? 'Black' : 'White'} to move`}
          disabled={busy}
          solution={null}
          line={line}
          initialLastMove={attempt.setupMove}
          controlsHost={controlsHost}
          latestOnly={phase.kind === 'playing'}
          onMove={move}
        />}
    info={<>
      {back}
      <p className={puzzleStyles.eyebrow}>{name} · Cycle {attempt.cycle}</p>
      <h3 id="woodpecker-puzzle" className={puzzleStyles.puzzleTitle} ref={titleRef} tabIndex={-1}>{side === 'black' ? 'Black' : 'White'} to move</h3>
      <dl className={puzzleStyles.facts}>
        <div><dt>Puzzle</dt><dd>{attempt.position} of {attempt.size}</dd></div>
        <div>
          <dt>Solving time</dt>
          <dd>{phase.kind === 'done'
            ? solvingTime(phase.result.elapsedMillis)
            : <SolvingClock key={attempt.attemptId} running={phase.kind === 'playing'} />}</dd>
        </div>
      </dl>
      <div ref={statusRef} tabIndex={-1} className={puzzleStyles.status} aria-live="polite">
        {phase.kind === 'paused' && <p>Paused. The clock is stopped.</p>}
        {feedback !== null && phase.kind === 'playing' &&
          <p className={puzzleStyles.feedback} data-outcome="correct">{feedback}</p>}
        {phase.kind === 'done' && <Outcome solved={phase.solved} result={phase.result} />}
      </div>
    </>}
    controls={<>
      {error !== null && <p className={puzzleStyles.error} role="alert">{error}</p>}
      <div className={puzzleStyles.playerActions}>
        {phase.kind === 'playing' && <>
          <button className={puzzleStyles.secondaryButton} type="button" disabled={busy}
            onClick={() => void pause(attempt, true)}>Pause</button>
          <button className={puzzleStyles.textButton} type="button" disabled={busy}
            onClick={() => void giveUp(attempt)}>Show solution</button>
        </>}
        {phase.kind === 'paused' && <button ref={resumeRef} className={puzzleStyles.primaryButton} type="button"
          disabled={busy} onClick={() => void pause(attempt, false)}>Continue</button>}
        {phase.kind === 'done' && (phase.result.cycleOver
          ? <Link className={puzzleStyles.primaryLink} to={routePath(WOODPECKER)}>See your results</Link>
          : <button className={puzzleStyles.primaryButton} type="button" onClick={() => void openNext()}>
              Next puzzle
            </button>)}
      </div>
      {phase.kind === 'playing' && <p className={puzzleStyles.muted}>
        A wrong move or Show solution counts as missed. If you leave, this puzzle starts again.
      </p>}
      <div ref={setControlsHost} />
    </>}
  />
}

function Outcome({ solved, result }: { solved: boolean; result: WoodpeckerResult }) {
  return <>
    <p className={puzzleStyles.feedback} data-outcome={solved ? 'correct' : 'incorrect'}>
      <strong>{solved ? 'Solved' : 'Missed'}</strong>{' '}
      {result.points} of {result.maxPoints} {result.maxPoints === 1 ? 'point' : 'points'}.
      {!solved && ' The board shows the solution; step back through its moves.'}
    </p>
    {result.cycleOver && <p>That was the last puzzle. This cycle is done.</p>}
    <a className={puzzleStyles.externalLink} href={result.gameUrl} target="_blank" rel="noreferrer">
      See the game on Lichess
    </a>
  </>
}

/** The time on this puzzle; the server keeps the one that counts. */
function SolvingClock({ running }: { running: boolean }) {
  const [shown, setShown] = useState(0)
  const passed = useRef(0)
  useEffect(() => {
    if (!running) return
    const from = Date.now() - passed.current
    const timer = window.setInterval(() => setShown(Date.now() - from), 1_000)
    return () => {
      window.clearInterval(timer)
      passed.current = Date.now() - from
    }
  }, [running])
  return <span role="timer">{solvingTime(shown)}</span>
}
