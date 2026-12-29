// The one screen of Play against Stockfish: a board as tall as the window with a column on each side, in the
// style of Practice positions (owner request, 2026-12-28).
import type { ReactNode } from 'react'
import { ChessBoard, type BoardOrientation } from '../../shared/chess/ChessBoard'
import { START_FEN } from '../openings/openingExplorer'
import styles from './ThinkingPractice.module.css'

/** The board stays in the same place before, during, and after a game; only the sides change. */
export function PlayArea({ label, board, left, right }: {
  label: string
  /** The board; the starting position, to look at only, when there is no game. */
  board?: ReactNode
  left?: ReactNode
  right?: ReactNode
}) {
  return (
    <section className={styles.playArea} aria-label={label} data-title-beside data-no-bar>
      <div className={styles.board} data-active-board>
        <div className={styles.boardRow}>{board ?? <StillBoard label="The starting position" />}</div>
      </div>
      <div className={styles.sideBox} data-area="left"><div className={styles.sideBoxInner} data-scrolls>{left}</div></div>
      <div className={styles.sideBox} data-area="right"><div className={styles.sideBoxInner} data-scrolls>{right}</div></div>
    </section>
  )
}

export function StillBoard({ label, fen = START_FEN, orientation = 'white', lastMove = null }: {
  label: string
  fen?: string
  orientation?: BoardOrientation
  lastMove?: string | null
}) {
  return <ChessBoard fen={fen} orientation={orientation} label={label} highlight={lastMove} arrow={null} />
}
