// Left of the board in Practice positions: the most played moves, and what there is to say about
// the opponent's replies. Moved from GuidedGame.tsx.
import { COMMON_REPLY_RANGE } from './guidedGameText'
import { CommonMoves } from './GuidedGameCommonMoves'
import styles from './ThinkingPractice.module.css'

/**
 * What Lichess players played in the position on the board, down to the board's bottom edge,
 * whoever is to move (owner request, 2026-12-27). The list is there to look at: only a click plays
 * a move of it. The Autoreplay switch is in the settings box (owner decision, 2026-12-28).
 */
export function RepliesPanel({
  fen,
  played,
  asking,
  repliesOver,
  lichessMissing,
  error,
  onChoose,
  onAskAgain,
}: {
  /** The position on the board. */
  fen: string
  /** The move played from it in the game, when an earlier position is shown. */
  played: string | null
  asking: boolean
  /** Lichess has no more replies and Stockfish may not give one: the owner moves both sides. */
  repliesOver: boolean
  lichessMissing: boolean
  error: string | null
  /** Plays a move of the list; null while the board takes no moves. */
  onChoose: ((move: string) => void) | null
  onAskAgain: () => void
}) {
  return (
    <section className={`${styles.compact} ${styles.repliesBox}`} aria-labelledby="replies-title">
      <h3 id="replies-title" className={styles.visuallyHidden}>Your opponent&rsquo;s replies</h3>
      {asking && <p className={styles.visuallyHidden} role="status">Looking up the most played replies at {COMMON_REPLY_RANGE}…</p>}
      {repliesOver && (
        <p className={styles.reason} role="status">
          {lichessMissing ? 'Lichess is not connected' : 'Lichess has no more games here'}, so you move both sides.
          Stockfish can reply instead: turn on Stockfish replies in the settings.
        </p>
      )}
      {error !== null && (
        <div>
          <p className={styles.error} role="alert">{error}</p>
          <button className={styles.textButton} type="button" onClick={onAskAgain}>Ask again</button>
        </div>
      )}
      <div className={styles.repliesList}>
        <CommonMoves key={fen} fen={fen} played={played} title="Most played in Lichess" onChoose={onChoose} />
      </div>
    </section>
  )
}
