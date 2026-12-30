// The board's own buttons on Play against Stockfish, the same before and during a game, with the
// settings box that opens above them.
import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { BoardIcon } from './GuidedGame'
import { PlaySwitchBox } from './PlaySwitchBox'
import styles from './ThinkingPractice.module.css'

export function PlayButtons({ onRestart, flipTitle = 'Flip board', onFlip, moves, within }: {
  onRestart: (() => void) | null
  flipTitle?: string
  onFlip: (() => void) | null
  /** The switch for the most common moves; null once the game is over. */
  moves: { on: boolean; disabled: boolean; onTurn: (on: boolean) => void } | null
  /** The element that holds these buttons, and the settings box over them. */
  within: HTMLElement | null
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const shown = open && moves !== null && within !== null
  return (
    <>
      <button className={styles.iconButton} type="button" title="Starting position" aria-label="Starting position"
        disabled={onRestart === null} onClick={() => onRestart?.()}>
        <BoardIcon name="restart" />
      </button>
      <button className={styles.iconButton} type="button" title={flipTitle} aria-label="Flip board"
        disabled={onFlip === null} onClick={() => onFlip?.()}>
        <BoardIcon name="flip" />
      </button>
      <button className={styles.iconButton} type="button" title="Settings" aria-label="Settings" aria-haspopup="dialog"
        aria-expanded={shown} aria-controls={shown ? id : undefined} disabled={moves === null} onClick={() => setOpen(!open)}>
        <BoardIcon name="settings" />
      </button>
      {shown && createPortal(
        <PlaySwitchBox id={id} on={moves.on} disabled={moves.disabled} within={within}
          onTurn={moves.onTurn} onClose={() => setOpen(false)} />, within)}
    </>
  )
}
