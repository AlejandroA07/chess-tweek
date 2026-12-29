// The one screen of Play against Stockfish: a board as tall as the window with a column on each side,
// in the style of the Explorer (owner requests, 2026-12-28 and 2026-12-29).
import type { ReactNode, Ref } from 'react'
import { ChessBoard, type BoardOrientation } from '../../shared/chess/ChessBoard'
import { START_FEN } from '../openings/openingExplorer'
import styles from './ThinkingPractice.module.css'

/** The board stays in the same place before, during, and after a game; only the sides change. */
export function PlayArea({ label, board, left, message, settings, controls, right }: {
  label: string
  /** The board; the starting position, to look at only, when there is no game. */
  board?: ReactNode
  left?: ReactNode
  /** What went wrong, over the buttons, where it shows however long the left column is. */
  message?: ReactNode
  /** The box that opens above the board's buttons. */
  settings?: ReactNode
  /** The board's buttons in the bottom left corner, or where the board is to put them. */
  controls?: Ref<HTMLDivElement>
  right?: ReactNode
}) {
  return (
    <section className={styles.playArea} aria-label={label} data-title-beside data-no-bar>
      <div className={styles.board} data-active-board>
        <div className={styles.boardRow}>{board ?? <StillBoard label="The starting position" />}</div>
      </div>
      <div className={styles.sideBox} data-area="left">
        <div className={styles.sideBoxInner} data-play-side>
          <div className={styles.playScroll}>{left}</div>
          <div className={styles.gameMessage}>{message}</div>
          <div className={styles.boardControls}>
            {settings}
            <div ref={controls} />
          </div>
        </div>
      </div>
      <div className={styles.sideBox} data-area="right"><div className={styles.sideBoxInner} data-play-side>{right}</div></div>
    </section>
  )
}

export function StillBoard({ label, orientation = 'white' }: { label: string; orientation?: BoardOrientation }) {
  return <ChessBoard fen={START_FEN} orientation={orientation} label={label} highlight={null} arrow={null} />
}
