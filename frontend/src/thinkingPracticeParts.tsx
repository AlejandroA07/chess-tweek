import styles from './ThinkingPractice.module.css'
import type { Answer, HelpLevel, RoutineStep } from './thinkingPracticeApi'
import { isTrainingRequestError } from './trainingRequestError'

/** Shared parts of the Training pages: connection state, session failures, and the routine's answers. */

export type ConnectionState = 'checking' | 'disconnected' | 'connected' | 'unavailable'
export type SessionFailure = (failure: 'not_connected' | 'session_unavailable') => void

export const HELP_STORAGE_KEY = 'chess-tweek.thinking-practice.help'

export function StepPrompt({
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

export function MoveChoice({
  candidate,
  notSure,
  allowNotSure = true,
  onNotSure,
  onClear,
}: {
  candidate: string | null
  notSure: boolean
  /** Whether Not sure of a move is offered; a game move is required. */
  allowNotSure?: boolean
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
        {allowNotSure && (
          <label className={styles.check}>
            <input type="checkbox" checked={notSure} onChange={(event) => onNotSure(event.target.checked)} />
            Not sure of a move
          </label>
        )}
      </div>
    </fieldset>
  )
}

export function answerText(answer: Answer | undefined) {
  if (answer === undefined) return ''
  if (answer.text.length > 0) return answer.notSure ? `${answer.text} (Not sure)` : answer.text
  return 'Not sure'
}

export function storedHelpLevel(): HelpLevel {
  try {
    const value = window.localStorage.getItem(HELP_STORAGE_KEY)
    return value === 'cues' || value === 'none' ? value : 'full'
  } catch {
    return 'full'
  }
}

/** "29. Kxg7" style text for the move that produced the position after {@code fen}'s side. */
export function moveText(previousFen: string, san: string) {
  const [, side, , , , fullmove] = previousFen.split(' ')
  return side === 'w' ? `${fullmove}. ${san}` : `${fullmove}... ${san}`
}

/** Numbered move text for a line played from {@code fen}. */
export function lineText(fen: string, sans: string[]) {
  const fields = fen.split(' ')
  return lineTextAt({ whiteToMove: fields[1] === 'w', moveNumber: Number(fields[5]) || 1 }, sans)
}

/** The side to move and the move number of a position, as {@link lineTextAt} numbers from them. */
export type Turn = { whiteToMove: boolean; moveNumber: number }

/** The turn after one move is played from {@code fen}. */
export function turnAfterMove(fen: string): Turn {
  const fields = fen.split(' ')
  const whiteToMove = fields[1] === 'w'
  const moveNumber = Number(fields[5]) || 1
  return { whiteToMove: !whiteToMove, moveNumber: whiteToMove ? moveNumber : moveNumber + 1 }
}

/** Numbered move text for a line played from a position with this turn. */
export function lineTextAt(turn: Turn, sans: string[]) {
  let white = turn.whiteToMove
  let number = turn.moveNumber
  const parts: string[] = []
  sans.forEach((san, index) => {
    if (white) parts.push(`${number}. ${san}`)
    else parts.push(index === 0 ? `${number}... ${san}` : san)
    if (!white) number += 1
    white = !white
  })
  return parts.join(' ')
}

export function squaresText(move: string) {
  return `${move.slice(0, 2)} to ${move.slice(2, 4)}${move.length > 4 ? ` (${move[4]})` : ''}`
}

/** Hands a session failure to the shell; true when it did. */
export function reportSessionFailure(error: unknown, onSessionFailure: SessionFailure) {
  if (isTrainingRequestError(error) &&
      (error.code === 'not_connected' || error.code === 'session_unavailable')) {
    onSessionFailure(error.code)
    return true
  }
  return false
}
