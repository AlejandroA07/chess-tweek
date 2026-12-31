// Stepping through a game on a board: the buttons and the arrow keys. Moved from ChessBoard.tsx.
import type { ReactNode } from 'react'
import styles from './ChessBoard.module.css'

/** One step through a board's moves. */
export type StepTo = 'start' | 'back' | 'forward' | 'end'

/**
 * Stepping through moves that a page keeps, such as a game or a line. Without it, a board steps
 * through its own history of moves played on it.
 */
export type BoardNavigation = { atStart: boolean; atEnd: boolean; onStep: (step: StepTo) => void }

export const STEP_KEYS: Record<string, StepTo> = { ArrowLeft: 'back', ArrowRight: 'forward', Home: 'start', End: 'end' }

/** The step for a key: the left and right arrows, Home, and End; null for any other key. */
export function boardStepForKey(key: string): StepTo | null {
  return STEP_KEYS[key] ?? null
}

/**
 * The step buttons under a board: first, previous, next, and last, as in the Game Review. The
 * arrow keys, Home, and End do the same while the board has focus.
 */
export function BoardSteps({ navigation, label = 'Move navigation' }: { navigation: BoardNavigation; label?: string }) {
  const { atStart, atEnd, onStep } = navigation
  return (
    <div className={styles.steps} role="group" aria-label={label}>
      <button type="button" disabled={atStart} aria-label="First position" onClick={() => onStep('start')}>|&lt;</button>
      <button type="button" disabled={atStart} aria-label="Previous move" onClick={() => onStep('back')}>&lt;</button>
      <button type="button" disabled={atEnd} aria-label="Next move" onClick={() => onStep('forward')}>&gt;</button>
      <button type="button" disabled={atEnd} aria-label="Last position" onClick={() => onStep('end')}>&gt;|</button>
    </div>
  )
}

const NOWHERE: BoardNavigation = { atStart: true, atEnd: true, onStep: () => undefined }

/** The buttons of a page whose board has no moves to step through yet; `children` are the page's own. */
export function IdleBoardControls({ children }: { children: ReactNode }) {
  return <div className={styles.annotationControls} data-detached="true"><BoardSteps navigation={NOWHERE} />{children}</div>
}
