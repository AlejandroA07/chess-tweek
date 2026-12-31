// The board's own buttons on Play against Stockfish, the same before and during a game, with the
// settings box that opens above them.
import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { BoardButton } from '../../shared/chess/BoardButton'
import { PlaySwitchBox } from './PlaySwitchBox'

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
      <BoardButton icon="restart" label="Starting position"
        disabled={onRestart === null} onClick={() => onRestart?.()} />
      <BoardButton icon="flip" label="Flip board" title={flipTitle}
        disabled={onFlip === null} onClick={() => onFlip?.()} />
      <BoardButton icon="settings" label="Settings" aria-haspopup="dialog"
        aria-expanded={shown} aria-controls={shown ? id : undefined} disabled={moves === null} onClick={() => setOpen(!open)} />
      {shown && createPortal(
        <PlaySwitchBox id={id} on={moves.on} disabled={moves.disabled} within={within}
          onTurn={moves.onTurn} onClose={() => setOpen(false)} />, within)}
    </>
  )
}
