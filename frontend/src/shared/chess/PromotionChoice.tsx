// Choosing the piece a pawn promotes to. Moved from ChessBoard.tsx.
import styles from './ChessBoard.module.css'
import { type Side, GLYPHS } from './boardRules'

export const PROMOTION_PIECES = [
  { kind: 'q', name: 'Queen' },
  { kind: 'n', name: 'Knight' },
  { kind: 'r', name: 'Rook' },
  { kind: 'b', name: 'Bishop' },
] as const

/** The four pieces a pawn can become, over the board; the queen button takes focus first. */
export function PromotionChoice({
  side,
  disabled,
  onChoose,
  onCancel,
}: {
  side: Side
  disabled: boolean
  onChoose: (piece: string) => void
  onCancel: () => void
}) {
  return (
    <div className={styles.promotion} role="group" aria-label="Promote the pawn to">
      <div className={styles.promotionPieces}>
        {PROMOTION_PIECES.map(({ kind, name }, index) => (
          <button
            key={kind}
            type="button"
            className={styles.promotionPiece}
            aria-label={name}
            disabled={disabled}
            autoFocus={index === 0}
            onClick={() => onChoose(kind)}
          >
            <span className={styles.piece} data-color={side} aria-hidden="true">
              {GLYPHS[kind]}{'︎'}
            </span>
          </button>
        ))}
      </div>
      <button type="button" className={styles.annotationToggle} onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}
