import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { InteractiveChessBoard } from './ChessBoard'
import { gameReviewHref } from './gameRef'
import styles from './ThinkingPractice.module.css'
import {
  commitDecision,
  loadCurrentExercise,
  loadLoopOverview,
  LoopRequestError,
  saveLoopSelfAssessment,
  startExercise,
  tryExerciseAgain,
  type LoopExercise,
  type LoopFeedback,
  type LoopOverview,
  type LoopSource,
  type RatingRange,
} from './puzzleLoopApi'
import {
  HELP_LABELS,
  HELP_ORDER,
  STEPS,
  type Answer,
  type HelpLevel,
  type RoutineStep,
  type SelfAssessment,
  type Step,
} from './thinkingPracticeApi'
import {
  answerText,
  HELP_STORAGE_KEY,
  lineText,
  MoveChoice,
  moveText,
  reportSessionFailure,
  StepPrompt,
  storedHelpLevel,
  type ConnectionState,
  type SessionFailure,
} from './thinkingPracticeParts'

const RANGE_STORAGE_KEY = 'chess-tweek.puzzle-loop.range'
const DRAFT_STORAGE_PREFIX = 'chess-tweek.puzzle-loop.draft.'
const FALLBACK_RANGE: RatingRange = { min: 1400, max: 1799 }

type Stage =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'answering'; exercise: LoopExercise }
  | { kind: 'feedback'; exercise: LoopExercise; feedback: LoopFeedback; answers: Record<Step, Answer> }

export function PuzzleLoop({
  connectionState,
  routine,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  routine: RoutineStep[]
  onSessionFailure: SessionFailure
}) {
  const connected = connectionState === 'connected'
  const [overview, setOverview] = useState<LoopOverview | null>(null)
  const [overviewState, setOverviewState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [stage, setStage] = useState<Stage>({ kind: 'idle' })
  const [range, setRange] = useState<RangeDraft>(storedRange)
  const [message, setMessage] = useState<string | null>(null)

  const refreshOverview = useCallback(async (signal?: AbortSignal) => {
    if (!connected) {
      setOverviewState('ready')
      return
    }
    try {
      setOverview(await loadLoopOverview(signal))
      setOverviewState('ready')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      if (reportSessionFailure(error, onSessionFailure)) return
      setOverviewState('failed')
    }
  }, [connected, onSessionFailure])

  useEffect(() => {
    const controller = new AbortController()
    void refreshOverview(controller.signal)
    return () => controller.abort()
  }, [refreshOverview])

  const limits = overview?.ratingLimits ?? { lowest: 400, highest: 3300, minSpan: 99 }
  const rangeError = rangeProblem(range, limits)
  const validRange: RatingRange | null = rangeError === null ? { min: Number(range.min), max: Number(range.max) } : null

  const begin = async (action: () => Promise<LoopExercise | null>) => {
    setStage({ kind: 'starting' })
    setMessage(null)
    try {
      const exercise = await action()
      if (exercise === null) {
        setStage({ kind: 'idle' })
        setMessage('There is no unfinished position to continue. Start a new one.')
        void refreshOverview()
        return
      }
      setStage({ kind: 'answering', exercise })
    } catch (error) {
      setStage({ kind: 'idle' })
      if (reportSessionFailure(error, onSessionFailure)) return
      setMessage(error instanceof LoopRequestError && error.code === 'no_position'
        ? 'No position is available. Analyze one of your games under Games, or widen the library rating range.'
        : 'The next position could not be loaded. Nothing has changed; try again.')
    }
  }

  const startNext = () => {
    if (validRange === null) return
    saveRange(validRange)
    void begin(() => startExercise(validRange))
  }

  const finishOrContinue = (exercise: LoopExercise, feedback: LoopFeedback, answers: Record<Step, Answer>) => {
    setStage({ kind: 'feedback', exercise, feedback, answers })
    if (feedback.next === null) void refreshOverview()
  }

  if (overviewState === 'loading') {
    return (
      <section className={styles.panel} aria-live="polite">
        <p className={styles.eyebrow}>Thinking Practice</p>
        <h2>Loading Puzzle Loop…</h2>
      </section>
    )
  }

  const shownRange = stage.kind === 'answering' || stage.kind === 'feedback' ? stage.exercise.range : validRange

  return (
    <div className={styles.page}>
      <a className={styles.backLink} href="#/training/thinking">Back to Thinking Practice</a>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>Thinking Practice</p>
        <h2>Puzzle Loop</h2>
        <p>
          Apply Read, Choose, Test, and Verify to one position after another. Nothing is timed,
          and there is no score.
        </p>
      </section>
      {!connected && (
        <p className={styles.notice} role="status">
          Puzzle Loop needs a Lichess connection, because it uses your analyzed games and saves
          your practice.
        </p>
      )}
      {overviewState === 'failed' && (
        <div className={styles.notice} role="alert">
          <p>Puzzle Loop could not be loaded. Your saved practice is unchanged.</p>
          <button className={styles.textButton} type="button" onClick={() => void refreshOverview()}>Retry</button>
        </div>
      )}
      {stage.kind === 'answering' && (
        <Decision
          // Each decision gets its own draft and fresh state.
          key={`${stage.exercise.exerciseId}-${stage.exercise.decisionIndex}`}
          exercise={stage.exercise}
          routine={routine}
          about={<LoopAbout overview={overview} range={shownRange} compact />}
          onCommitted={(feedback, answers) => finishOrContinue(stage.exercise, feedback, answers)}
          onStale={() => {
            setStage({ kind: 'idle' })
            setMessage('This position was already answered or replaced, perhaps in another tab. Continue or start a new position.')
            void refreshOverview()
          }}
          onSessionFailure={onSessionFailure}
        />
      )}
      {stage.kind === 'feedback' && (
        <Feedback
          key={`${stage.feedback.exerciseId}-${stage.feedback.decisionIndex}`}
          exercise={stage.exercise}
          feedback={stage.feedback}
          answers={stage.answers}
          routine={routine}
          about={<LoopAbout overview={overview} range={shownRange} compact />}
          onSessionFailure={onSessionFailure}
          onContinue={(next) => setStage({ kind: 'answering', exercise: next })}
          onNext={() => {
            const next = stage.exercise.range
            void begin(() => startExercise(next))
          }}
          onTryAgain={() => void begin(() => tryExerciseAgain(stage.feedback.exerciseId))}
        />
      )}
      {(stage.kind === 'idle' || stage.kind === 'starting') && (
        <>
          <LoopAbout overview={overview} range={shownRange} compact={false} />
          {connected && overview !== null && (
            <section className={styles.panel} aria-labelledby="loop-start-title">
              <h3 id="loop-start-title">Start</h3>
              <RangeFields range={range} limits={limits} error={rangeError} onChange={setRange} />
              {message !== null && <p className={styles.error} role="alert">{message}</p>}
              <div className={styles.actions}>
                {overview.openExerciseId !== null && (
                  <button
                    className={styles.primaryButton}
                    type="button"
                    disabled={stage.kind === 'starting'}
                    onClick={() => void begin(loadCurrentExercise)}
                  >
                    Continue where you left off
                  </button>
                )}
                <button
                  className={overview.openExerciseId !== null ? styles.secondaryButton : styles.primaryButton}
                  type="button"
                  disabled={stage.kind === 'starting' || validRange === null}
                  onClick={startNext}
                >
                  {stage.kind === 'starting' ? 'Loading…' : overview.openExerciseId !== null ? 'Start a new position' : 'Start Puzzle Loop'}
                </button>
              </div>
              {overview.openExerciseId !== null && (
                <p className={styles.reason}>Starting a new position leaves the unfinished one unanswered; it is not counted.</p>
              )}
              <p className={styles.reason}>{countsText(overview.counts)}</p>
            </section>
          )}
        </>
      )}
    </div>
  )
}

/** What the mode is for and where positions come from; shown before and during practice. */
function LoopAbout({
  overview,
  range,
  compact,
}: {
  overview: LoopOverview | null
  range: RatingRange | null
  compact: boolean
}) {
  const libraryText = overview !== null && !overview.libraryAvailable
    ? 'The puzzle library is empty. Import it under Admin to add Lichess puzzles.'
    : range === null ? 'Lichess puzzles within the rating range you set.' : `Lichess puzzles rated ${range.min}–${range.max}.`
  return (
    <section className={styles.panel} data-state="about" aria-labelledby={compact ? 'loop-about-compact' : 'loop-about'}>
      <h3 id={compact ? 'loop-about-compact' : 'loop-about'}>What you are practising</h3>
      <p>
        Use the routine the way you would in a game: work out for yourself whether there is
        something to find. Some positions hide a tactic, some come from your own mistakes, and
        some are ordinary moves where a sensible move is enough.
      </p>
      <dl className={styles.sources}>
        <div>
          <dt>Your mistakes</dt>
          <dd>
            {overview === null
              ? 'Positions where you played an inaccuracy, mistake, or blunder in an analyzed game.'
              : overview.ownPuzzlePositions === 0
                ? 'None yet. Analyze one of your games under Games to add them.'
                : `${countText(overview.ownPuzzlePositions)} where you played an inaccuracy, mistake, or blunder in an analyzed game.`}
          </dd>
        </div>
        <div>
          <dt>Ordinary moves</dt>
          <dd>
            {overview === null
              ? 'Positions from your analyzed games where the analysis flagged no error or tactic.'
              : overview.ordinaryPositions === 0
                ? 'None yet. They come from your analyzed games too.'
                : `${countText(overview.ordinaryPositions)} from your analyzed games where the analysis flagged no error or tactic.`}
          </dd>
        </div>
        <div>
          <dt>Library puzzles</dt>
          <dd>{libraryText}</dd>
        </div>
      </dl>
      {!compact && (
        <p>
          Each new position comes from one of these at random. Where it came from is shown only
          after your last move in it, so it cannot hint at the answer. When a position needs more
          than one move, the routine starts again at Read after the opponent replies. Nothing here
          changes your Puzzle Training Lists.
        </p>
      )}
      {compact && <p className={styles.reason}>The source is shown after your last move in this position.</p>}
    </section>
  )
}

type RangeDraft = { min: string; max: string }

function RangeFields({
  range,
  limits,
  error,
  onChange,
}: {
  range: RangeDraft
  limits: LoopOverview['ratingLimits']
  error: string | null
  onChange: (range: RangeDraft) => void
}) {
  return (
    <fieldset className={styles.rangeFields} aria-describedby="loop-range-help">
      <legend>Library puzzle rating</legend>
      <label className={styles.field}>
        <span>From</span>
        <input
          type="number"
          inputMode="numeric"
          min={limits.lowest}
          max={limits.highest}
          value={range.min}
          onChange={(event) => onChange({ ...range, min: event.target.value })}
        />
      </label>
      <label className={styles.field}>
        <span>To</span>
        <input
          type="number"
          inputMode="numeric"
          min={limits.lowest}
          max={limits.highest}
          value={range.max}
          onChange={(event) => onChange({ ...range, max: event.target.value })}
        />
      </label>
      <small id="loop-range-help">
        Between {limits.lowest} and {limits.highest}, at least {limits.minSpan + 1} points wide.
        It applies only to library puzzles.
      </small>
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
    </fieldset>
  )
}

function Decision({
  exercise,
  routine,
  about,
  onCommitted,
  onStale,
  onSessionFailure,
}: {
  exercise: LoopExercise
  routine: RoutineStep[]
  about: ReactNode
  onCommitted: (feedback: LoopFeedback, answers: Record<Step, Answer>) => void
  onStale: () => void
  onSessionFailure: SessionFailure
}) {
  const draftKey = `${exercise.exerciseId}-${exercise.decisionIndex}`
  const [draft] = useState(() => readDraft(draftKey))
  const [stepIndex, setStepIndex] = useState(draft?.stepIndex ?? 0)
  const [answers, setAnswers] = useState<Partial<Record<Step, Answer>>>(draft?.answers ?? {})
  const [candidate, setCandidate] = useState<string | null>(draft?.candidate ?? null)
  const [moveNotSure, setMoveNotSure] = useState(draft?.moveNotSure ?? false)
  const [verifiedMove, setVerifiedMove] = useState<string | null | undefined>(draft?.verifiedMove)
  const [helpLevel, setHelpLevel] = useState<HelpLevel>(storedHelpLevel)
  const [mostHelp, setMostHelp] = useState<HelpLevel>(() => draft?.mostHelp ?? storedHelpLevel())
  const [committing, setCommitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState(
    exercise.decisionIndex === 0 ? 'New position. Step 1 of 4: Read' : `The opponent replied ${exercise.lastMoveSan}. Step 1 of 4: Read`)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusStep = useRef(exercise.decisionIndex > 0)

  const step = STEPS[stepIndex]
  const routineStep = routine.find((entry) => entry.key === step)!
  const answer = answers[step] ?? { text: '', notSure: false }
  const stepAnswered = answer.notSure || answer.text.trim().length > 0
  const moveChosen = moveNotSure || candidate !== null
  const lastStep = stepIndex === STEPS.length - 1
  const allAnswered = STEPS.every((key) => {
    const value = answers[key]
    return value !== undefined && (value.notSure || value.text.trim().length > 0)
  })
  const moveChangedAfterVerify = verifiedMove !== undefined && verifiedMove !== (moveNotSure ? null : candidate)

  useEffect(() => {
    if (!focusStep.current) return
    focusStep.current = false
    headingRef.current?.focus()
  }, [stepIndex])

  useEffect(() => {
    writeDraft(draftKey, { stepIndex, answers, candidate, moveNotSure, verifiedMove, mostHelp })
  }, [draftKey, stepIndex, answers, candidate, moveNotSure, verifiedMove, mostHelp])

  const changeHelp = (level: HelpLevel) => {
    setHelpLevel(level)
    if (HELP_ORDER.indexOf(level) < HELP_ORDER.indexOf(mostHelp)) setMostHelp(level)
    try {
      window.localStorage.setItem(HELP_STORAGE_KEY, level)
    } catch {
      // Storage is optional; the choice still applies to this page.
    }
  }

  const updateAnswer = (value: Answer) => {
    setAnswers((current) => ({ ...current, [step]: value }))
    if (step === 'verify') setVerifiedMove(moveNotSure ? null : candidate)
  }

  const goToStep = (nextIndex: number) => {
    setStepIndex(nextIndex)
    const title = routine.find((entry) => entry.key === STEPS[nextIndex])?.title ?? ''
    setAnnouncement(`Step ${nextIndex + 1} of ${STEPS.length}: ${title}`)
    focusStep.current = true
  }

  const commit = async () => {
    if (!allAnswered || !moveChosen || committing) return
    const final = trimmed(answers)
    setCommitting(true)
    setError(null)
    try {
      const feedback = await commitDecision(exercise, mostHelp, final, moveNotSure ? null : candidate)
      clearDraft(draftKey)
      onCommitted(feedback, final)
    } catch (failure) {
      setCommitting(false)
      if (reportSessionFailure(failure, onSessionFailure)) return
      if (failure instanceof LoopRequestError && failure.code === 'attempt_finished') {
        clearDraft(draftKey)
        onStale()
        return
      }
      setError(failure instanceof LoopRequestError && failure.code === 'illegal_move'
        ? 'That move is not legal in this position. Choose another move.'
        : 'Your answer could not be saved. Your draft is kept; try again.')
    }
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.board} data-active-board>
        <InteractiveChessBoard
          fen={exercise.fen}
          orientation={exercise.orientation}
          label={`Puzzle Loop: ${exercise.orientation} to move. Choosing a move marks it as your tentative move.`}
          disabled={committing}
          solution={null}
          initialLastMove={exercise.lastMove}
          arrow={candidate}
          onMove={(move) => {
            setCandidate(move)
            setMoveNotSure(false)
            setAnnouncement(`Tentative move marked with an arrow: ${move}`)
            return false
          }}
        />
      </div>
      <div className={styles.side}>
        <p className={styles.visuallyHidden} aria-live="polite">{announcement}</p>
        <section className={styles.panel} aria-labelledby="loop-step-title">
          <ExerciseFacts exercise={exercise} />
          {exercise.decisionIndex > 0 && (
            <p className={styles.notice}>
              Your next move in the same position. The opponent replied {exercise.lastMoveSan};
              start again at Read.
            </p>
          )}
          <div className={styles.stepHeader}>
            <p className={styles.eyebrow}>Step {stepIndex + 1} of {STEPS.length}</p>
            <h3 id="loop-step-title" ref={headingRef} tabIndex={-1}>{routineStep.title}</h3>
          </div>
          <label className={styles.helpControl}>
            <span>Questions</span>
            <select value={helpLevel} onChange={(event) => changeHelp(event.target.value as HelpLevel)}>
              {HELP_ORDER.map((level) => <option key={level} value={level}>{HELP_LABELS[level]}</option>)}
            </select>
          </label>
          <StepPrompt step={routineStep} helpLevel={helpLevel} onRestore={() => changeHelp('full')} />
          <div className={styles.field}>
            <label htmlFor={`loop-${draftKey}-${step}`}>Your reasoning</label>
            <textarea
              id={`loop-${draftKey}-${step}`}
              value={answer.text}
              maxLength={1000}
              rows={4}
              aria-describedby="loop-reasoning-help"
              onChange={(event) => updateAnswer({ ...answer, text: event.target.value })}
            />
            <small id="loop-reasoning-help">Up to 1,000 characters. Free text is never graded.</small>
          </div>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={answer.notSure}
              onChange={(event) => updateAnswer({ ...answer, notSure: event.target.checked })}
            />
            Not sure
          </label>
          {step !== 'read' && (
            <MoveChoice
              candidate={candidate}
              notSure={moveNotSure}
              onNotSure={(value) => {
                setMoveNotSure(value)
                if (value) setCandidate(null)
              }}
              onClear={() => setCandidate(null)}
            />
          )}
          {moveChangedAfterVerify && lastStep && (
            <div className={styles.warning} role="status">
              <p>Your move changed after you verified it. Check Verify again before committing.</p>
              <button
                className={styles.textButton}
                type="button"
                onClick={() => setVerifiedMove(moveNotSure ? null : candidate)}
              >
                I checked Verify again
              </button>
            </div>
          )}
          {error !== null && <p className={styles.error} role="alert">{error}</p>}
          <div className={styles.actions}>
            {stepIndex > 0 && (
              <button className={styles.secondaryButton} type="button" onClick={() => goToStep(stepIndex - 1)}>
                Back
              </button>
            )}
            {!lastStep ? (
              <button
                className={styles.primaryButton}
                type="button"
                disabled={!stepAnswered}
                onClick={() => goToStep(stepIndex + 1)}
              >
                Continue
              </button>
            ) : (
              <button
                className={styles.primaryButton}
                type="button"
                disabled={!allAnswered || !moveChosen || moveChangedAfterVerify || committing}
                onClick={() => void commit()}
              >
                {committing ? 'Saving…' : 'Commit answer'}
              </button>
            )}
          </div>
          <p className={styles.reason}>
            {!stepAnswered ? 'Write your reasoning or choose Not sure to continue.'
              : !lastStep ? ''
                : !allAnswered ? 'Answer every step, or choose Not sure, before committing.'
                  : !moveChosen ? 'Play your move on the board, or choose Not sure of a move, before committing.'
                    : moveChangedAfterVerify ? 'Check Verify again for your new move before committing.'
                      : 'The checked moves appear after you commit.'}
          </p>
        </section>
        {about}
      </div>
    </div>
  )
}

function ExerciseFacts({ exercise }: { exercise: LoopExercise }) {
  const toMove = exercise.orientation === 'white' ? 'White' : 'Black'
  const mover = exercise.orientation === 'white' ? 'Black' : 'White'
  return (
    <dl className={styles.facts}>
      <div>
        <dt>To move</dt>
        <dd>{toMove}</dd>
      </div>
      <div>
        <dt>{mover} just played</dt>
        <dd className={styles.move}>{moveText(exercise.previousFen, exercise.lastMoveSan)}</dd>
      </div>
      <div>
        <dt>Practice</dt>
        <dd>{exercise.kind === 'independent' ? 'Independent' : 'Assisted'}</dd>
      </div>
    </dl>
  )
}

function Feedback({
  exercise,
  feedback,
  answers,
  routine,
  about,
  onSessionFailure,
  onContinue,
  onNext,
  onTryAgain,
}: {
  exercise: LoopExercise
  feedback: LoopFeedback
  answers: Record<Step, Answer>
  routine: RoutineStep[]
  about: ReactNode
  onSessionFailure: SessionFailure
  onContinue: (next: LoopExercise) => void
  onNext: () => void
  onTryAgain: () => void
}) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headingRef.current?.focus(), [])

  return (
    <div className={styles.workspace}>
      <div className={styles.board} data-active-board>
        <InteractiveChessBoard
          fen={exercise.fen}
          orientation={exercise.orientation}
          label="Reference line on the board. Step through it, or play moves to explore; nothing is saved."
          disabled={false}
          solution={null}
          initialLastMove={exercise.lastMove}
          line={feedback.referenceLine}
          onMove={() => true}
        />
      </div>
      <div className={styles.side}>
        <section className={styles.panel} data-state="feedback" aria-labelledby="loop-feedback-title">
          <h3 id="loop-feedback-title" ref={headingRef} tabIndex={-1}>Your answer is saved</h3>
          <p className={styles.result} data-result={feedback.moveResult}>{resultSentence(feedback)}</p>
          <p className={styles.kind}>{kindSentence(feedback, exercise)}</p>
          <ol className={styles.referenceSteps}>
            {routine.map((step) => (
              <li key={step.key}>
                <h4>{step.title}</h4>
                <p className={styles.yourAnswer}><strong>Your answer: </strong>{answerText(answers[step.key])}</p>
              </li>
            ))}
          </ol>
          <dl className={styles.referenceMoves}>
            <div>
              <dt>Checked moves</dt>
              <dd className={styles.move}>{feedback.acceptedMovesSan.join(', ')}</dd>
            </div>
            <div>
              <dt>Reference line</dt>
              <dd className={styles.move}>{lineText(exercise.fen, feedback.referenceLineSan)}</dd>
            </div>
          </dl>
          <p className={styles.reason}>
            Only the moves are checked. There is no written explanation for these positions, so
            compare your reasoning with the line yourself.
          </p>
          <OwnComparison feedback={feedback} routine={routine} onSessionFailure={onSessionFailure} />
          {feedback.next !== null ? (
            <>
              <p>
                This position needs another move from you. After the reference move the opponent
                replies {feedback.next.lastMoveSan}.
              </p>
              <div className={styles.actions}>
                <button className={styles.primaryButton} type="button" onClick={() => onContinue(feedback.next!)}>
                  Continue to your next move
                </button>
              </div>
            </>
          ) : (
            <>
              {feedback.source !== null && <SourceReveal source={feedback.source} />}
              <div className={styles.actions}>
                <button className={styles.primaryButton} type="button" onClick={onNext}>
                  Next position
                </button>
                <button className={styles.secondaryButton} type="button" onClick={onTryAgain}>
                  Try again
                </button>
              </div>
              <p className={styles.reason}>Try again repeats this position as assisted practice.</p>
            </>
          )}
        </section>
        {about}
      </div>
    </div>
  )
}

/** The player's own comparison of each answer with the line, saved apart from the move result. */
function OwnComparison({
  feedback,
  routine,
  onSessionFailure,
}: {
  feedback: LoopFeedback
  routine: RoutineStep[]
  onSessionFailure: SessionFailure
}) {
  const [assessments, setAssessments] = useState<Partial<Record<Step, SelfAssessment>>>({})
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')

  const save = async () => {
    setSaveState('saving')
    try {
      await saveLoopSelfAssessment(feedback, assessments)
      setSaveState('saved')
    } catch (failure) {
      if (reportSessionFailure(failure, onSessionFailure)) return
      setSaveState('failed')
    }
  }

  return (
    <fieldset className={styles.assessment}>
      <legend>Your own comparison</legend>
      <p>Compare each answer with the reference line. This is your own assessment; it does not change the checked move result.</p>
      {routine.map((step) => (
        <label key={step.key} className={styles.field}>
          <span>{step.title}</span>
          <select
            value={assessments[step.key] ?? ''}
            onChange={(event) => {
              const value = event.target.value
              setSaveState('idle')
              setAssessments((current) => {
                const next = { ...current }
                if (value === '') delete next[step.key]
                else next[step.key] = value as SelfAssessment
                return next
              })
            }}
          >
            <option value="">Not compared</option>
            <option value="matched">Matched the reference</option>
            <option value="partly">Partly matched</option>
            <option value="missed">Missed it</option>
          </select>
        </label>
      ))}
      <div className={styles.actions}>
        <button
          className={styles.secondaryButton}
          type="button"
          disabled={Object.keys(assessments).length === 0 || saveState === 'saving'}
          onClick={() => void save()}
        >
          {saveState === 'saving' ? 'Saving…' : 'Save comparison'}
        </button>
        <span role="status">
          {saveState === 'saved' ? 'Comparison saved.' : saveState === 'failed' ? 'The comparison could not be saved. Try again.' : ''}
        </span>
      </div>
    </fieldset>
  )
}

function SourceReveal({ source }: { source: LoopSource }) {
  if (source.kind === 'library') {
    return (
      <div className={styles.given}>
        <h4>Where it came from</h4>
        <p>
          Lichess puzzle {source.puzzleId}
          {source.rating !== null && `, rated ${source.rating}`}.
          {source.themes.length > 0 && ` Themes: ${source.themes.map(themeName).join(', ')}.`}
        </p>
        {source.puzzleId !== null && (
          <a href={`https://lichess.org/training/${source.puzzleId}`} target="_blank" rel="noreferrer">
            Open the puzzle on Lichess
          </a>
        )}
      </div>
    )
  }
  const move = source.ply === null ? '' : ` on move ${Math.ceil(source.ply / 2)}`
  const what = source.kind === 'ordinary'
    ? `an ordinary move${move}, where the analysis flagged no error, tactic, or mate`
    : `${article(source.label ?? 'error')} ${source.label ?? 'error'} you played${move}`
  return (
    <div className={styles.given}>
      <h4>Where it came from</h4>
      <p>
        From one of your games: {what}.
        {source.openingName !== null && ` Opening: ${source.openingName}.`}
      </p>
      {source.gameSource !== null && source.gameId !== null && (
        <a href={gameReviewHref({ source: source.gameSource, id: source.gameId }, source.ply ?? undefined)}>
          Open the game at this move
        </a>
      )}
    </div>
  )
}

function resultSentence(feedback: LoopFeedback) {
  if (feedback.moveResult === 'not_sure') return 'You answered Not sure for the move.'
  if (feedback.moveResult === 'checked_answer') return `${feedback.moveSan} is one of the checked answers.`
  return `${feedback.moveSan} is not among the checked answers. That does not make it wrong; compare it with the reference line.`
}

function kindSentence(feedback: LoopFeedback, exercise: LoopExercise) {
  if (feedback.kind === 'independent') return 'Recorded as independent practice.'
  return exercise.tryAgain
    ? 'Recorded as assisted practice, because this is a Try again.'
    : 'Recorded as assisted practice, because you have seen this position’s answer before.'
}

function countsText(counts: LoopOverview['counts']) {
  if (counts.finishedExercises === 0 && counts.committedDecisions === 0) return 'No positions answered yet.'
  const finished = counts.finishedExercises === 1 ? '1 position finished' : `${counts.finishedExercises} positions finished`
  const checked = counts.independentCheckedAnswers === 1
    ? '1 independent checked answer'
    : `${counts.independentCheckedAnswers} independent checked answers`
  return `${finished}; ${checked}.`
}

function countText(count: number) {
  return count === 1 ? '1 position' : `${count} positions`
}

function article(word: string) {
  return /^[aeiou]/.test(word) ? 'an' : 'a'
}

/** "backRankMate" as "back rank mate". */
function themeName(theme: string) {
  return theme.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase()
}

function rangeProblem(range: RangeDraft, limits: LoopOverview['ratingLimits']) {
  const min = Number(range.min)
  const max = Number(range.max)
  if (range.min.trim() === '' || range.max.trim() === '' || !Number.isInteger(min) || !Number.isInteger(max)) {
    return 'Enter whole numbers for both ratings.'
  }
  if (min < limits.lowest || max > limits.highest) {
    return `Ratings must be between ${limits.lowest} and ${limits.highest}.`
  }
  if (max - min < limits.minSpan) return `The range must be at least ${limits.minSpan + 1} points wide.`
  return null
}

function storedRange(): RangeDraft {
  try {
    const raw = window.localStorage.getItem(RANGE_STORAGE_KEY)
    const value: unknown = raw === null ? null : JSON.parse(raw)
    if (typeof value === 'object' && value !== null) {
      const { min, max } = value as Record<string, unknown>
      if (Number.isInteger(min) && Number.isInteger(max)) return { min: String(min), max: String(max) }
    }
  } catch {
    // Fall back to the default range.
  }
  return { min: String(FALLBACK_RANGE.min), max: String(FALLBACK_RANGE.max) }
}

function saveRange(range: RatingRange) {
  try {
    window.localStorage.setItem(RANGE_STORAGE_KEY, JSON.stringify(range))
  } catch {
    // Storage is optional; the range still applies to this page.
  }
}

function trimmed(answers: Partial<Record<Step, Answer>>): Record<Step, Answer> {
  const result = {} as Record<Step, Answer>
  for (const step of STEPS) {
    const answer = answers[step] ?? { text: '', notSure: true }
    result[step] = { text: answer.text.trim(), notSure: answer.notSure }
  }
  return result
}

type Draft = {
  stepIndex: number
  answers: Partial<Record<Step, Answer>>
  candidate: string | null
  moveNotSure: boolean
  verifiedMove: string | null | undefined
  mostHelp: HelpLevel
}

/** A saved draft for this decision, or null when there is none or it is unreadable. */
function readDraft(key: string): Draft | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_PREFIX + key)
    if (raw === null) return null
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return null
    const draft = value as Record<string, unknown>
    const answers: Partial<Record<Step, Answer>> = {}
    if (typeof draft.answers === 'object' && draft.answers !== null) {
      for (const step of STEPS) {
        const answer = (draft.answers as Record<string, unknown>)[step]
        if (typeof answer === 'object' && answer !== null) {
          const { text, notSure } = answer as Record<string, unknown>
          if (typeof text === 'string' && text.length <= 1000 && typeof notSure === 'boolean') {
            answers[step] = { text, notSure }
          }
        }
      }
    }
    const isMove = (move: unknown): move is string =>
      typeof move === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)
    return {
      stepIndex: Number.isInteger(draft.stepIndex) && (draft.stepIndex as number) >= 0 &&
        (draft.stepIndex as number) < STEPS.length ? draft.stepIndex as number : 0,
      answers,
      candidate: isMove(draft.candidate) ? draft.candidate : null,
      moveNotSure: draft.moveNotSure === true,
      verifiedMove: isMove(draft.verifiedMove) ? draft.verifiedMove
        : draft.verifiedMove === null ? null : undefined,
      mostHelp: draft.mostHelp === 'cues' || draft.mostHelp === 'none' ? draft.mostHelp : 'full',
    }
  } catch {
    return null
  }
}

function writeDraft(key: string, draft: Draft) {
  try {
    window.sessionStorage.setItem(DRAFT_STORAGE_PREFIX + key, JSON.stringify(draft))
  } catch {
    // Storage is optional; the draft still lives in this page.
  }
}

function clearDraft(key: string) {
  try {
    window.sessionStorage.removeItem(DRAFT_STORAGE_PREFIX + key)
  } catch {
    // Nothing to clear.
  }
}
