import { useEffect, useRef, useState, type ReactNode } from 'react'
import styles from './ThinkingPractice.module.css'
import { HELP_LABELS, HELP_ORDER, STEPS, type Answer, type HelpLevel, type RoutineStep, type Step } from './thinkingPracticeApi'
import { HELP_STORAGE_KEY, MoveChoice, StepPrompt, storedHelpLevel } from './thinkingPracticeParts'

/**
 * The routine answered before one move, shared by Puzzle Loop and Guided Game: Read, Choose,
 * Test, and Verify one at a time, the help levels, Not sure, the tentative move, the Verify
 * recheck, and a draft kept in session storage until the answer is committed.
 */
export type RoutineForm = ReturnType<typeof useRoutineForm>

export function useRoutineForm({
  draftKey,
  routine,
  allowMoveNotSure,
  opening,
  focusFirstStep,
}: {
  /** Where the draft is kept in session storage; a new key starts a fresh draft. */
  draftKey: string
  routine: RoutineStep[]
  /** Whether the move may be Not sure; a game move may not. */
  allowMoveNotSure: boolean
  /** What the first announcement says before naming the first step, such as "New position." */
  opening: string
  /** Moves focus to the first step's heading on mount, for a decision that follows another. */
  focusFirstStep: boolean
}) {
  const [draft] = useState(() => readDraft(draftKey))
  const [stepIndex, setStepIndex] = useState(draft?.stepIndex ?? 0)
  const [answers, setAnswers] = useState<Partial<Record<Step, Answer>>>(draft?.answers ?? {})
  const [candidate, setCandidate] = useState<string | null>(draft?.candidate ?? null)
  const [moveNotSure, setMoveNotSureState] = useState(allowMoveNotSure && (draft?.moveNotSure ?? false))
  const [verifiedMove, setVerifiedMove] = useState<string | null | undefined>(draft?.verifiedMove)
  const [helpLevel, setHelpLevel] = useState<HelpLevel>(storedHelpLevel)
  const [mostHelp, setMostHelp] = useState<HelpLevel>(() => draft?.mostHelp ?? storedHelpLevel())
  const [announcement, setAnnouncement] = useState(
    () => `${opening} Step 1 of ${STEPS.length}: ${routine.find((entry) => entry.key === STEPS[0])?.title ?? ''}`)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusStep = useRef(focusFirstStep)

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

  return {
    allowMoveNotSure,
    stepIndex,
    step,
    routineStep,
    answer,
    candidate,
    moveNotSure,
    helpLevel,
    mostHelp,
    announcement,
    headingRef,
    stepAnswered,
    moveChosen,
    lastStep,
    allAnswered,
    moveChangedAfterVerify,
    ready: allAnswered && moveChosen && !moveChangedAfterVerify,
    changeHelp(level: HelpLevel) {
      setHelpLevel(level)
      if (HELP_ORDER.indexOf(level) < HELP_ORDER.indexOf(mostHelp)) setMostHelp(level)
      try {
        window.localStorage.setItem(HELP_STORAGE_KEY, level)
      } catch {
        // Storage is optional; the choice still applies to this page.
      }
    },
    updateAnswer(value: Answer) {
      setAnswers((current) => ({ ...current, [step]: value }))
      if (step === 'verify') setVerifiedMove(moveNotSure ? null : candidate)
    },
    goToStep(nextIndex: number) {
      setStepIndex(nextIndex)
      const title = routine.find((entry) => entry.key === STEPS[nextIndex])?.title ?? ''
      setAnnouncement(`Step ${nextIndex + 1} of ${STEPS.length}: ${title}`)
      focusStep.current = true
    },
    /** Marks a move played on the board as the tentative move. */
    chooseMove(move: string) {
      setCandidate(move)
      setMoveNotSureState(false)
      setAnnouncement(`Tentative move marked with an arrow: ${move}`)
    },
    setMoveNotSure(value: boolean) {
      if (!allowMoveNotSure) return
      setMoveNotSureState(value)
      if (value) setCandidate(null)
    },
    clearMove() {
      setCandidate(null)
    },
    confirmVerify() {
      setVerifiedMove(moveNotSure ? null : candidate)
    },
    /** Every step's answer, trimmed; an unanswered step counts as Not sure. */
    finalAnswers(): Record<Step, Answer> {
      const result = {} as Record<Step, Answer>
      for (const key of STEPS) {
        const value = answers[key] ?? { text: '', notSure: true }
        result[key] = { text: value.text.trim(), notSure: value.notSure }
      }
      return result
    },
    clearDraft() {
      clearDraft(draftKey)
    },
  }
}

/** The question panel for a routine form; {@code header} sits above the step. */
export function RoutinePanel({
  form,
  idPrefix,
  header,
  error,
  committing,
  readyReason,
  onCommit,
}: {
  form: RoutineForm
  /** Makes the panel's element IDs unique on the page. */
  idPrefix: string
  header?: ReactNode
  error: string | null
  committing: boolean
  /** The line shown when the answer can be committed. */
  readyReason: string
  onCommit: () => void
}) {
  const { answer, step, stepIndex, lastStep } = form
  const fieldId = `${idPrefix}-${step}`
  return (
    <section className={styles.panel} aria-labelledby={`${idPrefix}-step-title`}>
      {header}
      <div className={styles.stepHeader}>
        <p className={styles.eyebrow}>Step {stepIndex + 1} of {STEPS.length}</p>
        <h3 id={`${idPrefix}-step-title`} ref={form.headingRef} tabIndex={-1}>{form.routineStep.title}</h3>
      </div>
      <label className={styles.helpControl}>
        <span>Questions</span>
        <select value={form.helpLevel} onChange={(event) => form.changeHelp(event.target.value as HelpLevel)}>
          {HELP_ORDER.map((level) => <option key={level} value={level}>{HELP_LABELS[level]}</option>)}
        </select>
      </label>
      <StepPrompt step={form.routineStep} helpLevel={form.helpLevel} onRestore={() => form.changeHelp('full')} />
      <div className={styles.field}>
        <label htmlFor={fieldId}>Your reasoning</label>
        <textarea
          id={fieldId}
          value={answer.text}
          maxLength={1000}
          rows={4}
          aria-describedby={`${idPrefix}-reasoning-help`}
          onChange={(event) => form.updateAnswer({ ...answer, text: event.target.value })}
        />
        <small id={`${idPrefix}-reasoning-help`}>Up to 1,000 characters. Free text is never graded.</small>
      </div>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={answer.notSure}
          onChange={(event) => form.updateAnswer({ ...answer, notSure: event.target.checked })}
        />
        Not sure
      </label>
      {step !== 'read' && (
        <MoveChoice
          candidate={form.candidate}
          notSure={form.moveNotSure}
          allowNotSure={form.allowMoveNotSure}
          onNotSure={form.setMoveNotSure}
          onClear={form.clearMove}
        />
      )}
      {form.moveChangedAfterVerify && lastStep && (
        <div className={styles.warning} role="status">
          <p>Your move changed after you verified it. Check Verify again before committing.</p>
          <button className={styles.textButton} type="button" onClick={form.confirmVerify}>
            I checked Verify again
          </button>
        </div>
      )}
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        {stepIndex > 0 && (
          <button className={styles.secondaryButton} type="button" onClick={() => form.goToStep(stepIndex - 1)}>
            Back
          </button>
        )}
        {!lastStep ? (
          <button
            className={styles.primaryButton}
            type="button"
            disabled={!form.stepAnswered}
            onClick={() => form.goToStep(stepIndex + 1)}
          >
            Continue
          </button>
        ) : (
          <button
            className={styles.primaryButton}
            type="button"
            disabled={!form.ready || committing}
            onClick={onCommit}
          >
            {committing ? 'Saving…' : 'Commit answer'}
          </button>
        )}
      </div>
      <p className={styles.reason}>
        {!form.stepAnswered ? 'Write your reasoning or choose Not sure to continue.'
          : !lastStep ? ''
            : !form.allAnswered ? 'Answer every step, or choose Not sure, before committing.'
              : !form.moveChosen
                ? form.allowMoveNotSure
                  ? 'Play your move on the board, or choose Not sure of a move, before committing.'
                  : 'Play your move on the board before committing.'
                : form.moveChangedAfterVerify ? 'Check Verify again for your new move before committing.'
                  : readyReason}
      </p>
    </section>
  )
}

const DRAFT_STORAGE_PREFIX = 'chess-tweek.routine.draft.'

type Draft = {
  stepIndex: number
  answers: Partial<Record<Step, Answer>>
  candidate: string | null
  moveNotSure: boolean
  verifiedMove: string | null | undefined
  mostHelp: HelpLevel
}

/** A saved draft, or null when there is none or it is unreadable. */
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
