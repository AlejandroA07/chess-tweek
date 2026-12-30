// The one screen of Play against Stockfish: a board as tall as the window with a column on each side,
// in the style of the Explorer (owner requests, 2026-12-28 and 2026-12-29).
import type { ReactNode, Ref } from 'react'
import { ChessBoard } from '../../shared/chess/ChessBoard'
import { MovesBox } from '../../shared/chess/MovesBox'
import { START_FEN } from '../openings/openingExplorer'
import styles from './ThinkingPractice.module.css'

/** The board stays in the same place before, during, and after a game; only the sides change. */
export function PlayArea({ label, board, opponent, left, message, actions, moves, controls, right }: {
  label: string
  /** The board; the starting position, to look at only, when there is no game. */
  board?: ReactNode
  /** Stockfish's rating and the score, at the top of the left column, where they do not scroll away. */
  opponent?: ReactNode
  left?: ReactNode
  /** What went wrong, over the game's buttons. */
  message?: ReactNode
  /** The mode, the side to play and the ways to end the game, between the Play button and the board's buttons. */
  actions?: ReactNode
  /** The moves of the game; without one, the box stands empty. */
  moves?: ReactNode
  /** The board's buttons in the bottom right corner, or where the board is to put them. */
  controls?: Ref<HTMLDivElement>
  right?: ReactNode
}) {
  return (
    <section className={styles.playArea} aria-label={label} data-title-beside data-no-bar>
      <div className={styles.board} data-active-board>
        <div className={styles.boardRow}>
          {board ?? <ChessBoard fen={START_FEN} orientation="white" label="The starting position" highlight={null} arrow={null} />}
        </div>
      </div>
      <div className={styles.sideBox} data-area="left">
        <div className={styles.sideBoxInner} data-play-side>
          {opponent}
          <div className={styles.playScroll}>{left}</div>
        </div>
      </div>
      <div className={styles.sideBox} data-area="right">
        <div className={styles.sideBoxInner} data-play-side>
          {moves ?? <MovesBox startFen={START_FEN} opening={null} moves={[]} shown={0} onShow={() => {}} />}
          {right}
          <div className={styles.gameButtons}>
            <div className={styles.gameMessage}>{message}</div>
            {actions}
          </div>
          <div className={styles.boardControls}><div ref={controls} /></div>
        </div>
      </div>
    </section>
  )
}
