// The small arrows inside the timer and the rating on Play against Stockfish.
import { BoardIcon } from '../../shared/chess/BoardButton'
import styles from './ThinkingPractice.module.css'

/** For the mouse only: the box itself takes the up and down keys. */
export function PlaySteps({ up, down, canUp, canDown, onStep }: {
  up: string
  down: string
  canUp: boolean
  canDown: boolean
  onStep: (direction: 1 | -1) => void
}) {
  return (
    <span className={styles.clockSteps}>
      <button type="button" tabIndex={-1} aria-label={up} disabled={!canUp} onClick={() => onStep(1)}>
        <BoardIcon name="up" />
      </button>
      <button type="button" tabIndex={-1} aria-label={down} disabled={!canDown} onClick={() => onStep(-1)}>
        <BoardIcon name="down" />
      </button>
    </span>
  )
}
