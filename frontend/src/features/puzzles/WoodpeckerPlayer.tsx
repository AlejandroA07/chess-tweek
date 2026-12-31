import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { storeResult } from '../../shared/api/queryClient'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { IdleBoardControls } from '../../shared/chess/boardSteps'
import { BoardBesideChoices } from '../../shared/ui/BoardLayout'
import { reportSessionFailure, type SessionFailure } from './PuzzlePlayer'
import puzzleStyles from './PuzzleTraining.module.css'
import { PuzzleRequestError } from './puzzles'
import { StartingBoard } from './StartingBoard'
import styles from './Woodpecker.module.css'
import {
  createWoodpeckerSet,
  openWoodpeckerPuzzle,
  pauseWoodpecker,
  playWoodpeckerMove,
  showWoodpeckerSolution,
  startWoodpeckerCycle,
  WOODPECKER_QUERY,
  type Woodpecker,
  type WoodpeckerAttempt,
  type WoodpeckerEntry,
  type WoodpeckerResult,
  type WoodpeckerSet,
  type WoodpeckerStep,
} from './woodpeckerApi'
import { WoodpeckerButtons } from './WoodpeckerButtons'
import { WoodpeckerResults } from './WoodpeckerResults'
import {
  averageMillis,
  currentCycle,
  daysLeftText,
  daysText,
  puzzlesPerDay,
  setsWithResults,
  solvingTime,
  startFailureText,
  WOODPECKER_KINDS,
} from './woodpeckerText'

type Phase =
  /** Waits for the owner: opening a puzzle starts its clock. */
  | { kind: 'ready' }
  | { kind: 'loading' }
  | { kind: 'playing'; attempt: WoodpeckerAttempt }
  | { kind: 'paused'; attempt: WoodpeckerAttempt }
  | { kind: 'done'; attempt: WoodpeckerAttempt; solved: boolean; result: WoodpeckerResult }
  | { kind: 'failed'; text: string }

/**
 * Solves one set's puzzles in their order (docs/specs/woodpecker-method.md, "Solving"). It says
 * nothing about a puzzle before its end: no theme, rating, opening, number of moves or hint.
 */
export function WoodpeckerPlayer({ entry, overview, stepHost, startHost, replaced, onReplaced, onStart, onSessionFailure }: {
  entry: WoodpeckerEntry
  overview: Woodpecker
  /** The place among the choices for what comes next; null while it is not there yet. */
  stepHost: HTMLElement | null
  /** The place for Start at the foot of the choices, left of the board; null while it is not there yet. */
  startHost: HTMLElement | null
  /** This player took the place of another because a new set was made. */
  replaced: boolean
  onReplaced: () => void
  /** The owner starts this set, so the page stays with it. */
  onStart: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'ready' })
  const [line, setLine] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** The results stand in the board's place, never while a puzzle is open. */
  const [showResults, setShowResults] = useState(false)
  /** Seen from the other side, until the next puzzle. */
  const [flipped, setFlipped] = useState(false)
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null)
  const [buttonsHost, setButtonsHost] = useState<HTMLDivElement | null>(null)
  const queryClient = useQueryClient()
  const { kind, current: set } = entry
  const { name } = WOODPECKER_KINDS[kind]
  const reload = () => void queryClient.invalidateQueries({ queryKey: WOODPECKER_QUERY })

  const load = () => {
    setPhase({ kind: 'loading' })
    setLine([])
    setFeedback(null)
    setError(null)
    setNotice(null)
    setShowResults(false)
    setFlipped(false)
  }

  const openNext = async (setId: number) => {
    load()
    try {
      setPhase({ kind: 'playing', attempt: await openWoodpeckerPuzzle(setId) })
    } catch (requestError) {
      reportSessionFailure(requestError, onSessionFailure)
      const code = requestError instanceof PuzzleRequestError ? requestError.code : null
      if (code === 'session_complete' || code === 'session_not_found') {
        // The cycle ended meanwhile, for example in another window or after its four weeks.
        setNotice('There was no puzzle left to solve in this cycle.')
        setPhase({ kind: 'ready' })
        reload()
        return
      }
      setPhase({ kind: 'failed', text: 'The puzzle could not be opened. Try again.' })
    }
  }

  /** Opens the next puzzle, after making the set or starting the cycle that it needs. */
  const start = async () => {
    onStart()
    if (set?.status === 'solving') return openNext(set.id)
    load()
    try {
      const next = await (needsNewSet(set) ? createWoodpeckerSet(kind) : startWoodpeckerCycle(set.id))
      await storeResult(queryClient, WOODPECKER_QUERY, next)
      const made = next.kinds.find((made) => made.kind === kind)?.current ?? null
      if (made === null) throw new PuzzleRequestError('unavailable')
      await openNext(made.id)
    } catch (requestError) {
      reportSessionFailure(requestError, onSessionFailure)
      setError(startFailureText(requestError, kind))
      setPhase({ kind: 'ready' })
      reload()
    }
  }

  // Keep focus on the content that replaced the control the owner just used.
  const titleRef = useRef<HTMLHeadingElement>(null)
  const statusRef = useRef<HTMLDivElement>(null)
  const resumeRef = useRef<HTMLButtonElement>(null)
  const startRef = useRef<HTMLButtonElement>(null)
  const begun = useRef(replaced)
  useEffect(() => {
    if (phase.kind === 'ready') {
      // The page opens without moving focus. Results that open have taken it already.
      if (begun.current && document.activeElement === document.body) startRef.current?.focus()
      return
    }
    begun.current = true
    if (phase.kind === 'playing' || phase.kind === 'loading' || phase.kind === 'failed') titleRef.current?.focus()
    else if (phase.kind === 'done') statusRef.current?.focus()
    else if (phase.kind === 'paused') resumeRef.current?.focus()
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
    reload()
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
  const bottom = (side === 'black') === flipped ? 'white' : 'black'

  const hasResults = setsWithResults(entry).length > 0
  const results = showResults && hasResults && (phase.kind === 'ready' || phase.kind === 'done')
    ? <WoodpeckerResults entry={entry} onSessionFailure={onSessionFailure} /> : null
  const open = phase.kind === 'loading' || phase.kind === 'playing' || phase.kind === 'paused'

  // Start stands with the set, left of the board. The results wait until no puzzle is open.
  const startArea = <>
    {stepHost !== null && createPortal(<>
      {notice !== null && phase.kind === 'ready' && <p role="status">{notice}</p>}
      <NextStep set={set} />
      {error !== null && phase.kind === 'ready' && <p className={puzzleStyles.error} role="alert">{error}</p>}
    </>, stepHost)}
    {startHost !== null && !open && createPortal(<div className={puzzleStyles.playerActions}>
      {phase.kind === 'ready' && <button ref={startRef} className={puzzleStyles.primaryButton} type="button"
        disabled={needsNewSet(set) && overview.library !== 'ready'} onClick={() => void start()}>{startLabel(set)}</button>}
      {hasResults && <button className={puzzleStyles.secondaryButton} type="button"
        onClick={() => setShowResults(!showResults)}>
        {showResults ? 'Back to the board' : 'Results'}
      </button>}
    </div>, startHost)}
  </>

  // The board's buttons keep their place at the foot of the right column, also without a board.
  const boardShown = phase.kind === 'ready' || phase.kind === 'playing' || phase.kind === 'done'
  const buttons = <WoodpeckerButtons entry={entry} overview={overview} within={buttonsHost}
    onFlip={boardShown && results === null ? () => setFlipped(!flipped) : null}
    onReplaced={onReplaced} onSessionFailure={onSessionFailure} />

  // The layout stays while the next puzzle loads, so nothing around the board jumps.
  if (attempt === null) {
    return <>
      {startArea}
      <BoardBesideChoices
        labelledBy="woodpecker-start"
        board={results ?? (phase.kind === 'ready' ? <StartingBoard orientation={bottom} /> : null)}
        info={<>
          <h3 id="woodpecker-start" className={phase.kind === 'ready' ? puzzleStyles.visuallyHidden : puzzleStyles.puzzleTitle}
            ref={titleRef} tabIndex={-1}>
            {phase.kind === 'loading' ? 'Loading the puzzle…' : phase.kind === 'failed' ? 'No puzzle is open' : 'Ready to start'}
          </h3>
          {phase.kind === 'failed' && <p className={puzzleStyles.error} role="alert">{phase.text}</p>}
        </>}
        controls={<>
          {phase.kind === 'failed' && set !== null && <div className={puzzleStyles.playerActions}>
            <button className={puzzleStyles.primaryButton} type="button"
              onClick={() => void openNext(set.id)}>Open the puzzle again</button>
          </div>}
          <div ref={setButtonsHost} className={puzzleStyles.boardButtons}><IdleBoardControls>{buttons}</IdleBoardControls></div>
        </>}
      />
    </>
  }

  const board = phase.kind === 'paused'
    ? <div className={styles.paused}><p>The board is hidden while you pause.</p></div>
    : results

  return <>{startArea}<BoardBesideChoices
    labelledBy="woodpecker-puzzle"
    board={board ?? <InteractiveChessBoard
          key={attempt.attemptId}
          fen={attempt.positionFen}
          orientation={bottom}
          label={`Puzzle ${attempt.position}: ${side === 'black' ? 'Black' : 'White'} to move`}
          disabled={busy}
          solution={null}
          line={line}
          initialLastMove={attempt.setupMove}
          controlsHost={controlsHost}
          latestOnly={phase.kind === 'playing'}
          actions={buttons}
          onMove={move}
        />}
    info={<>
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
          ? <button className={puzzleStyles.primaryButton} type="button" onClick={() => {
              setShowResults(true)
              setPhase({ kind: 'ready' })
            }}>See your results</button>
          : set !== null && <button className={puzzleStyles.primaryButton} type="button"
              onClick={() => void openNext(set.id)}>Next puzzle</button>)}
      </div>
      {phase.kind === 'playing' && <p className={puzzleStyles.muted}>
        A wrong move or Show solution counts as missed. If you leave, this puzzle starts again.
      </p>}
      <div ref={setButtonsHost} className={puzzleStyles.boardButtons}>
        {board === null ? <div ref={setControlsHost} /> : <IdleBoardControls>{buttons}</IdleBoardControls>}
      </div>
    </>}
  /></>
}

/** A kind without a set, or with a finished one, starts with a new set. */
function needsNewSet(set: WoodpeckerSet | null): set is null | (WoodpeckerSet & { status: 'finished' }) {
  return set === null || set.status === 'finished'
}

function startLabel(set: WoodpeckerSet | null) {
  if (set === null) return 'Start'
  if (set.status === 'finished') return 'Start a new set'
  const { number, done } = currentCycle(set)
  if (set.status !== 'solving') return `Start cycle ${number + 1}`
  return number > 1 || done > 0 ? 'Continue' : 'Start'
}

/** Where the set stands against its days, and what comes next. */
function NextStep({ set }: { set: WoodpeckerSet | null }) {
  if (set === null) {
    return <p>Start makes the set and opens its first puzzle. The first cycle takes four weeks at most.</p>
  }
  const cycle = currentCycle(set)
  const average = averageMillis(cycle)
  const perDay = puzzlesPerDay(cycle, set.size)
  const nextTarget = cycle.number === 1 && average !== null ? average / 2 : null
  return <><p>
    {set.status === 'solving' && <>
      {daysLeftText(cycle)}.
      {cycle.targetMillis !== null && ` Target solving time: ${solvingTime(cycle.targetMillis)}.`}
    </>}
    {set.status === 'time_up' && <>
      The four weeks are over. The puzzles you did, {cycle.done}, become the set. Rest at least one full day, up to a
      week, before the next cycle.
    </>}
    {set.status === 'resting' && <>
      Cycle {cycle.number} took {daysText(cycle.days)}. Rest at least one full day, up to a week, then solve the set
      again in {daysText(Math.ceil(cycle.days / 2))}.
    </>}
    {set.status === 'finished' && (cycle.days === 1
      ? 'You solved the whole set in one day. The set is finished.'
      : 'You did all seven cycles. The set is finished.')}
  </p>
  {set.status === 'solving' && (perDay !== null || nextTarget !== null) && <p>
    {perDay !== null && `${perDay} ${perDay === 1 ? 'puzzle' : 'puzzles'} a day will finish it in time.`}
    {nextTarget !== null &&
      ` Cycle 1 has no time target. At this average, cycle 2 will ask for ${solvingTime(nextTarget)} a puzzle.`}
  </p>}</>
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
