import { useCallback, useEffect, useRef, useState } from 'react'
import { InteractiveChessBoard } from './ChessBoard'
import styles from './ThinkingPractice.module.css'
import {
  HELP_LABELS,
  HELP_ORDER,
  loadCatalog,
  loadPracticeProgress,
  loadReference,
  PracticeRequestError,
  recordExampleView,
  saveSelfAssessment,
  STAGE_LABELS,
  startAttempt,
  STEPS,
  submitResponse,
  type Answer,
  type Catalog,
  type Committed,
  type HelpLevel,
  type PracticePosition,
  type PracticeProgress,
  type Reference,
  type RoutineStep,
  type SelfAssessment,
  type Step,
} from './thinkingPracticeApi'

type ConnectionState = 'checking' | 'disconnected' | 'connected' | 'unavailable'
type SessionFailure = (failure: 'not_connected' | 'session_unavailable') => void

export type ThinkingRoute =
  | { kind: 'home' }
  | { kind: 'guided' }
  | { kind: 'position'; key: string }

export const THINKING_HOME = '#/training/thinking'
const GUIDED = '#/training/thinking/guided'
const HELP_STORAGE_KEY = 'chess-tweek.thinking-practice.help'
const DRAFT_STORAGE_PREFIX = 'chess-tweek.thinking-practice.draft.'

/** The Thinking Practice route for a hash, or null when the hash is not one. */
export function thinkingRoute(hash: string): ThinkingRoute | null {
  if (hash === THINKING_HOME) return { kind: 'home' }
  if (hash === GUIDED) return { kind: 'guided' }
  const match = /^#\/training\/thinking\/guided\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(hash)
  return match === null || match[1].length > 64 ? null : { kind: 'position', key: match[1] }
}

export function positionHref(key: string) {
  return `${GUIDED}/${key}`
}

export function ThinkingPractice({
  connectionState,
  route,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  route: ThinkingRoute
  onSessionFailure: SessionFailure
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [progress, setProgress] = useState<PracticeProgress | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  const refreshProgress = useCallback(async () => {
    if (connectionState !== 'connected') return
    try {
      setProgress(await loadPracticeProgress())
    } catch (error) {
      reportSessionFailure(error, onSessionFailure)
    }
  }, [connectionState, onSessionFailure])

  const load = useCallback(async (signal?: AbortSignal) => {
    setState('loading')
    try {
      setCatalog(await loadCatalog(signal))
      if (connectionState === 'connected') {
        try {
          setProgress(await loadPracticeProgress(signal))
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return
          reportSessionFailure(error, onSessionFailure)
          setProgress(null)
        }
      } else {
        setProgress(null)
      }
      setState('ready')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setState('failed')
    }
  }, [connectionState, onSessionFailure])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  if (route.kind === 'home') return <PracticeHome />
  if (state === 'loading') {
    return (
      <section className={styles.panel} aria-live="polite">
        <p className={styles.eyebrow}>Thinking Practice</p>
        <h2>Loading Guided Reasoning…</h2>
      </section>
    )
  }
  if (state === 'failed' || catalog === null) {
    return (
      <section className={styles.panel}>
        <p className={styles.eyebrow}>Thinking Practice</p>
        <h2>Guided Reasoning could not be loaded</h2>
        <p>The local backend did not return valid practice material. Your saved practice is unchanged.</p>
        <button className={styles.secondaryButton} type="button" onClick={() => void load()}>
          Retry
        </button>
      </section>
    )
  }
  if (route.kind === 'guided') {
    return <GuidedOverview catalog={catalog} progress={progress} connectionState={connectionState} />
  }
  const position = catalog.positions.find((candidate) => candidate.key === route.key)
  if (position === undefined) {
    return (
      <section className={styles.panel}>
        <p className={styles.eyebrow}>Guided Reasoning</p>
        <h2>That position is not available</h2>
        <a className={styles.secondaryLink} href={GUIDED}>Return to Guided Reasoning</a>
      </section>
    )
  }
  return (
    <PositionView
      // A new position gets fresh drafts.
      key={position.key}
      catalog={catalog}
      position={position}
      progress={progress?.[position.key] ?? null}
      connected={connectionState === 'connected'}
      onAnswered={refreshProgress}
      onSessionFailure={onSessionFailure}
    />
  )
}

function PracticeHome() {
  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>Training</p>
        <h2>Thinking Practice</h2>
        <p>
          Practise one thinking routine, Read, Choose, Test, and Verify, until the questions feel
          familiar. Nothing here is timed, and there is no score.
        </p>
      </section>
      <ul className={styles.modeGrid} aria-label="Practice modes">
        <li className={styles.modeCard}>
          <h3>Guided Reasoning</h3>
          <p>
            Worked examples, then predicting a move with your reasoning, then the whole routine on
            a new position, with less help each time.
          </p>
          <a className={styles.primaryLink} href={GUIDED}>Open Guided Reasoning</a>
        </li>
        <li className={styles.modeCard}>
          <h3>Puzzle Loop</h3>
          <p>The same routine applied again and again to your own puzzles, library puzzles, and quiet positions.</p>
          <span className={styles.planned}>Planned</span>
        </li>
        <li className={styles.modeCard}>
          <h3>Guided Game</h3>
          <p>An untimed game against local Stockfish, with the routine before each of your moves.</p>
          <span className={styles.planned}>Planned</span>
        </li>
      </ul>
    </div>
  )
}

function GuidedOverview({
  catalog,
  progress,
  connectionState,
}: {
  catalog: Catalog
  progress: PracticeProgress | null
  connectionState: ConnectionState
}) {
  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>Thinking Practice</p>
        <h2>Guided Reasoning</h2>
        <p>
          Each theme starts with a worked example. Then you predict a move and explain why, and
          finally you work through the whole routine on another position before seeing the
          reference.
        </p>
      </section>
      {connectionState !== 'connected' && (
        <p className={styles.notice} role="status">
          Positions and worked examples stay readable. Answering and saving practice require a
          Lichess connection.
        </p>
      )}
      <RoutineAid routine={catalog.routine} />
      <div className={styles.themeGrid}>
        {catalog.themes.map((theme) => (
          <section key={theme.key} className={styles.themeCard} aria-labelledby={`theme-${theme.key}`}>
            <h3 id={`theme-${theme.key}`}>{theme.title}</h3>
            <p>{theme.description}</p>
            <ol className={styles.positionList}>
              {catalog.positions.filter((position) => position.theme === theme.key).map((position) => (
                <li key={position.key}>
                  <a href={positionHref(position.key)}>{STAGE_LABELS[position.stage]}</a>
                  <span>{progressText(position, progress?.[position.key] ?? null)}</span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <p className={styles.attribution}>{catalog.attribution}</p>
    </div>
  )
}

function RoutineAid({ routine }: { routine: RoutineStep[] }) {
  return (
    <section className={styles.panel} aria-labelledby="routine-title">
      <h3 id="routine-title">The routine</h3>
      <ol className={styles.routine}>
        {routine.map((step) => (
          <li key={step.key}>
            <strong>{step.title}</strong>
            <span>{step.cue}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function progressText(position: PracticePosition, entry: PositionProgressOrNull) {
  if (entry === null) return 'Not started'
  if (position.stage === 'worked_example') {
    return entry.exampleViews === 1 ? 'Read once' : `Read ${entry.exampleViews} times`
  }
  if (entry.committed === 0) return 'Not answered'
  const times = entry.committed === 1 ? 'Answered once' : `Answered ${entry.committed} times`
  const last = entry.lastMoveResult === 'checked_answer'
    ? 'last move was a checked answer'
    : entry.lastMoveResult === 'not_sure' ? 'last move was Not sure' : 'last move was not among the checked answers'
  return `${times}; ${last}`
}

type PositionProgressOrNull = PracticeProgress[string] | null

function PositionView({
  catalog,
  position,
  progress,
  connected,
  onAnswered,
  onSessionFailure,
}: {
  catalog: Catalog
  position: PracticePosition
  progress: PositionProgressOrNull
  connected: boolean
  onAnswered: () => Promise<void>
  onSessionFailure: SessionFailure
}) {
  const theme = catalog.themes.find((candidate) => candidate.key === position.theme)
  const example = catalog.positions.find((candidate) =>
    candidate.theme === position.theme && candidate.stage === 'worked_example')
  const index = catalog.positions.indexOf(position)
  const next = catalog.positions[(index + 1) % catalog.positions.length]

  // One reading is one view, even when a development double render runs the effect twice.
  const viewRecorded = useRef(false)
  useEffect(() => {
    if (!connected || position.stage !== 'worked_example' || viewRecorded.current) return
    viewRecorded.current = true
    recordExampleView(position.key)
      .then(() => onAnswered())
      .catch((error: unknown) => reportSessionFailure(error, onSessionFailure))
  }, [connected, position.key, position.stage, onAnswered, onSessionFailure])

  return (
    <div className={styles.page}>
      <a className={styles.backLink} href={GUIDED}>Back to Guided Reasoning</a>
      <header className={styles.positionHeader}>
        <p className={styles.eyebrow}>{theme?.title ?? 'Guided Reasoning'}</p>
        <h2>{STAGE_LABELS[position.stage]}</h2>
        <PositionFacts position={position} />
      </header>
      {!connected && (
        <p className={styles.notice} role="status">
          {position.stage === 'worked_example'
            ? 'You are not connected to Lichess, so this reading is not counted.'
            : 'You can work through the routine now. Committing your answer and seeing the reference require a Lichess connection; your draft is kept.'}
        </p>
      )}
      {position.stage === 'worked_example' && position.workedReference !== null ? (
        <WorkedExample
          catalog={catalog}
          position={position}
          reference={position.workedReference}
          nextHref={positionHref(next.key)}
        />
      ) : (
        <Response
          catalog={catalog}
          position={position}
          progress={progress}
          connected={connected}
          exampleHref={example === undefined ? null : positionHref(example.key)}
          nextHref={positionHref(next.key)}
          onAnswered={onAnswered}
          onSessionFailure={onSessionFailure}
        />
      )}
    </div>
  )
}

function PositionFacts({ position }: { position: PracticePosition }) {
  const toMove = position.orientation === 'white' ? 'White' : 'Black'
  const mover = position.orientation === 'white' ? 'Black' : 'White'
  const sourceUrl = position.source.puzzleId === null
    ? `https://lichess.org/${position.source.gameId}#${position.source.ply}`
    : `https://lichess.org/training/${position.source.puzzleId}`
  return (
    <dl className={styles.facts}>
      <div>
        <dt>To move</dt>
        <dd>{toMove}</dd>
      </div>
      <div>
        <dt>{mover} just played</dt>
        <dd className={styles.move}>{moveText(position.previousFen, position.lastMoveSan)}</dd>
      </div>
      <div>
        <dt>Source</dt>
        <dd>
          <a href={sourceUrl} target="_blank" rel="noreferrer">
            {position.source.puzzleId === null ? 'Lichess game' : 'Lichess puzzle'}
          </a>
        </dd>
      </div>
    </dl>
  )
}

function WorkedExample({
  catalog,
  position,
  reference,
  nextHref,
}: {
  catalog: Catalog
  position: PracticePosition
  reference: Reference
  nextHref: string
}) {
  return (
    <div className={styles.workspace}>
      <div className={styles.board} data-active-board>
        <InteractiveChessBoard
          fen={position.fen}
          orientation={position.orientation}
          label={`Worked example: ${position.orientation} to move`}
          disabled={false}
          solution={null}
          initialLastMove={position.lastMove}
          arrow={reference.referenceLine[0]}
          onMove={() => false}
        />
      </div>
      <section className={styles.panel} data-state="teaching" aria-labelledby="worked-title">
        <h3 id="worked-title">How a strong player reasons here</h3>
        <ReferenceSteps routine={catalog.routine} steps={reference.steps} />
        <ReferenceMoves position={position} reference={reference} />
        <p className={styles.summary}>{reference.summary}</p>
        <div className={styles.actions}>
          <a className={styles.primaryLink} href={nextHref}>Try another position</a>
        </div>
      </section>
    </div>
  )
}

function ReferenceSteps({
  routine,
  steps,
  answers,
}: {
  routine: RoutineStep[]
  steps: Partial<Record<Step, string>>
  answers?: Partial<Record<Step, Answer>>
}) {
  return (
    <ol className={styles.referenceSteps}>
      {routine.filter((step) => steps[step.key] !== undefined).map((step) => (
        <li key={step.key}>
          <h4>{step.title}</h4>
          {answers?.[step.key] !== undefined && (
            <p className={styles.yourAnswer}>
              <strong>Your answer: </strong>
              {answerText(answers[step.key])}
            </p>
          )}
          <p>
            {answers !== undefined && <strong>Reference: </strong>}
            {steps[step.key]}
          </p>
        </li>
      ))}
    </ol>
  )
}

function ReferenceMoves({ position, reference }: { position: PracticePosition; reference: Reference }) {
  return (
    <dl className={styles.referenceMoves}>
      <div>
        <dt>Checked moves</dt>
        <dd className={styles.move}>{reference.acceptedMovesSan.join(', ')}</dd>
      </div>
      <div>
        <dt>Reference line</dt>
        <dd className={styles.move}>{lineText(position.fen, reference.referenceLineSan)}</dd>
      </div>
    </dl>
  )
}

type Phase =
  | { kind: 'answering' }
  | { kind: 'committing' }
  | { kind: 'committed'; committed: Committed }
  | { kind: 'reviewing'; reference: Reference }

function Response({
  catalog,
  position,
  progress,
  connected,
  exampleHref,
  nextHref,
  onAnswered,
  onSessionFailure,
}: {
  catalog: Catalog
  position: PracticePosition
  progress: PositionProgressOrNull
  connected: boolean
  exampleHref: string | null
  nextHref: string
  onAnswered: () => Promise<void>
  onSessionFailure: SessionFailure
}) {
  const steps: Step[] = position.stage === 'prediction' ? ['choose'] : [...STEPS]
  const [draft] = useState(() => readDraft(position.key, steps.length))
  const [phase, setPhase] = useState<Phase>({ kind: 'answering' })
  const [stepIndex, setStepIndex] = useState(draft?.stepIndex ?? 0)
  const [answers, setAnswers] = useState<Partial<Record<Step, Answer>>>(draft?.answers ?? {})
  const [candidate, setCandidate] = useState<string | null>(draft?.candidate ?? null)
  const [moveNotSure, setMoveNotSure] = useState(draft?.moveNotSure ?? false)
  const [verifiedMove, setVerifiedMove] = useState<string | null | undefined>(draft?.verifiedMove)
  const [helpLevel, setHelpLevel] = useState<HelpLevel>(storedHelpLevel)
  const [mostHelp, setMostHelp] = useState<HelpLevel>(() => draft?.mostHelp ?? storedHelpLevel())
  const [error, setError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [loadingReference, setLoadingReference] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const reviewHeadingRef = useRef<HTMLHeadingElement>(null)
  const focusStep = useRef(false)
  // A started attempt is reused when saving fails and is retried with the same help.
  const pendingAttempt = useRef<{ id: number; help: HelpLevel } | null>(null)

  const step = steps[stepIndex]
  const routineStep = catalog.routine.find((candidateStep) => candidateStep.key === step)!
  const answer = answers[step] ?? { text: '', notSure: false }
  const stepAnswered = answer.notSure || answer.text.trim().length > 0
  const moveChosen = moveNotSure || candidate !== null
  const lastStep = stepIndex === steps.length - 1
  const allAnswered = steps.every((key) => {
    const value = answers[key]
    return value !== undefined && (value.notSure || value.text.trim().length > 0)
  })
  const moveChangedAfterVerify = position.stage === 'full_routine' && verifiedMove !== undefined &&
    verifiedMove !== (moveNotSure ? null : candidate)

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
    // Verify answers for the move shown while writing it; a later change needs a recheck.
    if (step === 'verify') setVerifiedMove(moveNotSure ? null : candidate)
  }

  const goToStep = (nextIndex: number) => {
    setStepIndex(nextIndex)
    const title = catalog.routine.find((entry) => entry.key === steps[nextIndex])?.title ?? ''
    setAnnouncement(`Step ${nextIndex + 1} of ${steps.length}: ${title}`)
    focusStep.current = true
  }

  // Moving between steps, or starting again, puts focus on the step heading; the reference
  // view takes focus when it opens.
  useEffect(() => {
    if (phase.kind === 'reviewing') {
      reviewHeadingRef.current?.focus()
      return
    }
    if (!focusStep.current) return
    focusStep.current = false
    headingRef.current?.focus()
  }, [stepIndex, phase.kind])

  // Drafts survive leaving the page or a reconnect, until the answer is committed.
  useEffect(() => {
    if (phase.kind !== 'answering') return
    writeDraft(position.key, { stepIndex, answers, candidate, moveNotSure, verifiedMove, mostHelp })
  }, [position.key, phase.kind, stepIndex, answers, candidate, moveNotSure, verifiedMove, mostHelp])

  const commit = async () => {
    if (!allAnswered || !moveChosen) return
    setPhase({ kind: 'committing' })
    setError(null)
    try {
      let attempt = pendingAttempt.current
      if (attempt === null || attempt.help !== mostHelp) {
        attempt = { id: await startAttempt(position.key, mostHelp), help: mostHelp }
        pendingAttempt.current = attempt
      }
      const committed = await submitResponse(attempt.id, pick(answers, steps), moveNotSure ? null : candidate)
      pendingAttempt.current = null
      clearDraft(position.key)
      setPhase({ kind: 'committed', committed })
      setAnnouncement(resultSentence(committed))
      void onAnswered()
    } catch (failure) {
      setPhase({ kind: 'answering' })
      // A finished or replaced attempt cannot be reused; the next try starts a new one.
      if (failure instanceof PracticeRequestError && failure.code === 'attempt_finished') {
        pendingAttempt.current = null
      }
      if (reportSessionFailure(failure, onSessionFailure)) return
      setError(failure instanceof PracticeRequestError && failure.code === 'illegal_move'
        ? 'That move is not legal in this position. Choose another move.'
        : 'Your answer could not be saved. Your draft is kept; try again.')
    }
  }

  const showReference = async () => {
    if (loadingReference) return
    setLoadingReference(true)
    setError(null)
    try {
      setPhase({ kind: 'reviewing', reference: await loadReference(position.key) })
      setAnnouncement('Reference shown.')
    } catch (failure) {
      if (reportSessionFailure(failure, onSessionFailure)) return
      setError('The reference could not be loaded. Try again.')
    } finally {
      setLoadingReference(false)
    }
  }

  const answerAgain = () => {
    setPhase({ kind: 'answering' })
    setStepIndex(0)
    setAnswers({})
    setCandidate(null)
    setMoveNotSure(false)
    setVerifiedMove(undefined)
    setMostHelp(helpLevel)
    setError(null)
    pendingAttempt.current = null
    clearDraft(position.key)
    setAnnouncement('A new answer started. Your earlier answers stay saved.')
    focusStep.current = true
  }

  const reference = phase.kind === 'committed' ? phase.committed.reference
    : phase.kind === 'reviewing' ? phase.reference : null
  const answering = phase.kind === 'answering' || phase.kind === 'committing'

  return (
    <div className={styles.workspace}>
      <div className={styles.board} data-active-board>
        <InteractiveChessBoard
          fen={position.fen}
          orientation={position.orientation}
          label={`${STAGE_LABELS[position.stage]}: ${position.orientation} to move. Choosing a move marks it as your tentative move.`}
          disabled={!answering}
          solution={null}
          initialLastMove={position.lastMove}
          arrow={reference !== null ? reference.referenceLine[0] : candidate}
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
        {answering && (
          <section className={styles.panel} aria-labelledby="step-title">
            {progress !== null && progress.committed > 0 && (
              <div className={styles.notice}>
                <p>
                  You have answered this position before. A new answer counts as assisted
                  practice, because you have seen the reference.
                </p>
                <button
                  className={styles.textButton}
                  type="button"
                  disabled={!connected || loadingReference}
                  onClick={() => void showReference()}
                >
                  {loadingReference ? 'Loading…' : 'Show reference'}
                </button>
              </div>
            )}
            {position.givenSteps.read !== undefined && (
              <div className={styles.given}>
                <h3>Read (given)</h3>
                <p>{position.givenSteps.read}</p>
              </div>
            )}
            <div className={styles.stepHeader}>
              <p className={styles.eyebrow}>
                {steps.length > 1 ? `Step ${stepIndex + 1} of ${steps.length}` : 'Your prediction'}
              </p>
              <h3 id="step-title" ref={headingRef} tabIndex={-1}>{routineStep.title}</h3>
            </div>
            <label className={styles.helpControl}>
              <span>Questions</span>
              <select value={helpLevel} onChange={(event) => changeHelp(event.target.value as HelpLevel)}>
                {HELP_ORDER.map((level) => <option key={level} value={level}>{HELP_LABELS[level]}</option>)}
              </select>
            </label>
            <StepPrompt step={routineStep} helpLevel={helpLevel} onRestore={() => changeHelp('full')} />
            <div className={styles.field}>
              <label htmlFor={`${position.key}-${step}-reasoning`}>Your reasoning</label>
              <textarea
                id={`${position.key}-${step}-reasoning`}
                value={answer.text}
                maxLength={1000}
                rows={4}
                aria-describedby={`${position.key}-reasoning-help`}
                onChange={(event) => updateAnswer({ ...answer, text: event.target.value })}
              />
              <small id={`${position.key}-reasoning-help`}>Up to 1,000 characters. Free text is never graded.</small>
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
                  disabled={!connected || !allAnswered || !moveChosen || moveChangedAfterVerify ||
                    phase.kind === 'committing'}
                  onClick={() => void commit()}
                >
                  {phase.kind === 'committing' ? 'Saving…' : 'Commit answer'}
                </button>
              )}
            </div>
            <p className={styles.reason}>
              {commitReason({ connected, stepAnswered, allAnswered, moveChosen, lastStep, moveChangedAfterVerify })}
            </p>
          </section>
        )}
        {phase.kind === 'committed' && (
          <Feedback
            catalog={catalog}
            position={position}
            committed={phase.committed}
            answers={pick(answers, steps)}
            exampleHref={exampleHref}
            nextHref={nextHref}
            onAgain={answerAgain}
            onSessionFailure={onSessionFailure}
          />
        )}
        {phase.kind === 'reviewing' && (
          <section className={styles.panel} data-state="teaching" aria-labelledby="review-title">
            <h3 id="review-title" ref={reviewHeadingRef} tabIndex={-1}>Reference</h3>
            <ReferenceSteps routine={catalog.routine} steps={phase.reference.steps} />
            <ReferenceMoves position={position} reference={phase.reference} />
            <p className={styles.summary}>{phase.reference.summary}</p>
            <div className={styles.actions}>
              <button className={styles.primaryButton} type="button" onClick={answerAgain}>Answer again</button>
              <a className={styles.secondaryLink} href={nextHref}>Try another position</a>
              {exampleHref !== null && <a className={styles.secondaryLink} href={exampleHref}>Review example</a>}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

function StepPrompt({
  step,
  helpLevel,
  onRestore,
}: {
  step: RoutineStep
  helpLevel: HelpLevel
  onRestore: () => void
}) {
  if (helpLevel === 'full') {
    return (
      <ul className={styles.questions}>
        {step.questions.map((question) => <li key={question}>{question}</li>)}
      </ul>
    )
  }
  return (
    <div className={styles.compactPrompt}>
      {helpLevel === 'cues' && <p>{step.cue}</p>}
      <button className={styles.textButton} type="button" onClick={onRestore}>Show full questions</button>
    </div>
  )
}

function MoveChoice({
  candidate,
  notSure,
  onNotSure,
  onClear,
}: {
  candidate: string | null
  notSure: boolean
  onNotSure: (value: boolean) => void
  onClear: () => void
}) {
  return (
    <fieldset className={styles.moveChoice}>
      <legend>Your move</legend>
      <p>
        {candidate !== null
          ? <>Tentative move: <span className={styles.move}>{squaresText(candidate)}</span>. It is not committed until you commit your answer.</>
          : notSure ? 'You chose Not sure for the move.' : 'Play a move on the board to mark it as your tentative move.'}
      </p>
      <div className={styles.actions}>
        {candidate !== null && (
          <button className={styles.textButton} type="button" onClick={onClear}>Clear move</button>
        )}
        <label className={styles.check}>
          <input type="checkbox" checked={notSure} onChange={(event) => onNotSure(event.target.checked)} />
          Not sure of a move
        </label>
      </div>
    </fieldset>
  )
}

function Feedback({
  catalog,
  position,
  committed,
  answers,
  exampleHref,
  nextHref,
  onAgain,
  onSessionFailure,
}: {
  catalog: Catalog
  position: PracticePosition
  committed: Committed
  answers: Partial<Record<Step, Answer>>
  exampleHref: string | null
  nextHref: string
  onAgain: () => void
  onSessionFailure: SessionFailure
}) {
  const answered = STEPS.filter((step) => answers[step] !== undefined)
  const [assessments, setAssessments] = useState<Partial<Record<Step, SelfAssessment>>>({})
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => headingRef.current?.focus(), [])

  const save = async () => {
    setSaveState('saving')
    try {
      await saveSelfAssessment(committed.attemptId, assessments)
      setSaveState('saved')
    } catch (failure) {
      if (reportSessionFailure(failure, onSessionFailure)) return
      setSaveState('failed')
    }
  }

  return (
    <section className={styles.panel} data-state="feedback" aria-labelledby="feedback-title">
      <h3 id="feedback-title" ref={headingRef} tabIndex={-1}>Your answer is saved</h3>
      <p className={styles.result} data-result={committed.moveResult}>{resultSentence(committed)}</p>
      <p className={styles.kind}>
        {committed.kind === 'independent'
          ? 'Recorded as independent practice: you answered before seeing the reference.'
          : committed.referenceSeenBefore
            ? 'Recorded as assisted practice, because you had already seen this reference.'
            : 'Recorded as assisted practice: part of the reasoning was given.'}
      </p>
      <ReferenceSteps routine={catalog.routine} steps={pickSteps(committed.reference.steps, position)} answers={answers} />
      <ReferenceMoves position={position} reference={committed.reference} />
      <p className={styles.summary}>{committed.reference.summary}</p>
      <fieldset className={styles.assessment}>
        <legend>Your own comparison</legend>
        <p>Compare each answer with the reference. This is your own assessment; it does not change the checked move result.</p>
        {answered.map((step) => {
          const title = catalog.routine.find((entry) => entry.key === step)?.title ?? step
          return (
            <label key={step} className={styles.field}>
              <span>{title}</span>
              <select
                value={assessments[step] ?? ''}
                onChange={(event) => {
                  const value = event.target.value
                  setSaveState('idle')
                  setAssessments((current) => {
                    const nextValue = { ...current }
                    if (value === '') delete nextValue[step]
                    else nextValue[step] = value as SelfAssessment
                    return nextValue
                  })
                }}
              >
                <option value="">Not compared</option>
                <option value="matched">Matched the reference</option>
                <option value="partly">Partly matched</option>
                <option value="missed">Missed it</option>
              </select>
            </label>
          )
        })}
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
      <div className={styles.actions}>
        <a className={styles.primaryLink} href={nextHref}>Try another position</a>
        {exampleHref !== null && <a className={styles.secondaryLink} href={exampleHref}>Review example</a>}
        <button className={styles.textButton} type="button" onClick={onAgain}>Answer again</button>
      </div>
    </section>
  )
}

/** A prediction compares Read as given and the rest as reference; a full routine compares all. */
function pickSteps(steps: Partial<Record<Step, string>>, position: PracticePosition) {
  if (position.stage !== 'prediction') return steps
  const picked: Partial<Record<Step, string>> = {}
  for (const step of STEPS) {
    if (step !== 'read' && steps[step] !== undefined) picked[step] = steps[step]
  }
  return picked
}

function resultSentence(committed: Committed) {
  if (committed.moveResult === 'not_sure') return 'You answered Not sure for the move.'
  if (committed.moveResult === 'checked_answer') {
    return `${committed.moveSan} is one of the checked answers.`
  }
  return `${committed.moveSan} is not among the checked answers. That does not make it wrong; compare it with the reference.`
}

function commitReason({
  connected,
  stepAnswered,
  allAnswered,
  moveChosen,
  lastStep,
  moveChangedAfterVerify,
}: {
  connected: boolean
  stepAnswered: boolean
  allAnswered: boolean
  moveChosen: boolean
  lastStep: boolean
  moveChangedAfterVerify: boolean
}) {
  if (!stepAnswered) return 'Write your reasoning or choose Not sure to continue.'
  if (!lastStep) return ''
  if (!allAnswered) return 'Answer every step, or choose Not sure, before committing.'
  if (!moveChosen) return 'Play your move on the board, or choose Not sure of a move, before committing.'
  if (moveChangedAfterVerify) return 'Check Verify again for your new move before committing.'
  if (!connected) return 'Connect Lichess to save your answer and see the reference.'
  return 'The reference appears after you commit.'
}

type Draft = {
  stepIndex: number
  answers: Partial<Record<Step, Answer>>
  candidate: string | null
  moveNotSure: boolean
  verifiedMove: string | null | undefined
  mostHelp: HelpLevel
}

/** A saved draft for this position, or null when there is none or it is unreadable. */
function readDraft(positionKey: string, stepCount: number): Draft | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_PREFIX + positionKey)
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
        (draft.stepIndex as number) < stepCount ? draft.stepIndex as number : 0,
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

function writeDraft(positionKey: string, draft: Draft) {
  try {
    window.sessionStorage.setItem(DRAFT_STORAGE_PREFIX + positionKey, JSON.stringify(draft))
  } catch {
    // Storage is optional; the draft still lives in this page.
  }
}

function clearDraft(positionKey: string) {
  try {
    window.sessionStorage.removeItem(DRAFT_STORAGE_PREFIX + positionKey)
  } catch {
    // Nothing to clear.
  }
}

function pick(answers: Partial<Record<Step, Answer>>, steps: Step[]) {
  const picked: Partial<Record<Step, Answer>> = {}
  for (const step of steps) {
    const answer = answers[step]
    if (answer !== undefined) picked[step] = { text: answer.text.trim(), notSure: answer.notSure }
  }
  return picked
}

function answerText(answer: Answer | undefined) {
  if (answer === undefined) return ''
  if (answer.text.length > 0) return answer.notSure ? `${answer.text} (Not sure)` : answer.text
  return 'Not sure'
}

function storedHelpLevel(): HelpLevel {
  try {
    const value = window.localStorage.getItem(HELP_STORAGE_KEY)
    return value === 'cues' || value === 'none' ? value : 'full'
  } catch {
    return 'full'
  }
}

/** "29. Kxg7" style text for the move that produced the position after {@code fen}'s side. */
function moveText(previousFen: string, san: string) {
  const [, side, , , , fullmove] = previousFen.split(' ')
  return side === 'w' ? `${fullmove}. ${san}` : `${fullmove}... ${san}`
}

/** Numbered move text for a line played from {@code fen}. */
function lineText(fen: string, sans: string[]) {
  const fields = fen.split(' ')
  let white = fields[1] === 'w'
  let number = Number(fields[5]) || 1
  const parts: string[] = []
  sans.forEach((san, index) => {
    if (white) parts.push(`${number}. ${san}`)
    else parts.push(index === 0 ? `${number}... ${san}` : san)
    if (!white) number += 1
    white = !white
  })
  return parts.join(' ')
}

function squaresText(move: string) {
  return `${move.slice(0, 2)} to ${move.slice(2, 4)}${move.length > 4 ? ` (${move[4]})` : ''}`
}

/** Hands a session failure to the shell; true when it did. */
function reportSessionFailure(error: unknown, onSessionFailure: SessionFailure) {
  if (error instanceof PracticeRequestError &&
      (error.code === 'not_connected' || error.code === 'session_unavailable')) {
    onSessionFailure(error.code)
    return true
  }
  return false
}
