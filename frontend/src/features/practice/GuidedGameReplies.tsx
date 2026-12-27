// The opponent's replies in Practice positions: the autoreplay switch and the most played moves,
// left of the board. Moved from GuidedGame.tsx.
import { COMMON_REPLY_RANGE } from './guidedGameText'
import { CommonMoves } from './GuidedGameCommonMoves'
import styles from './ThinkingPractice.module.css'

/**
 * Autoreplay on: the opponent replies by itself, as the reply settings say. Off: the owner plays
 * each reply, on the board or from the list. Under the switch, what Lichess players played in the
 * position on the board, down to the board's bottom edge, whoever is to move (owner request,
 * 2026-12-27; until then the list showed only the opponent's moves, on request).
 */
export function RepliesPanel({
  fen,
  played,
  manual,
  asking,
  error,
  onManual,
  onChoose,
  onAskAgain,
}: {
  /** The position on the board. */
  fen: string
  /** The move played from it in the game, when an earlier position is shown. */
  played: string | null
  manual: boolean
  asking: boolean
  error: string | null
  onManual: (manual: boolean) => void
  /** Plays a move of the list; null while the board takes no moves. */
  onChoose: ((move: string) => void) | null
  onAskAgain: () => void
}) {
  return (
    <section className={`${styles.compact} ${styles.repliesBox}`} aria-labelledby="replies-title">
      <h3 id="replies-title" className={styles.visuallyHidden}>Your opponent&rsquo;s replies</h3>
      <button className={styles.switch} type="button" role="switch" aria-checked={!manual} onClick={() => onManual(!manual)}>
        <span>Autoreplay</span>
        <span className={styles.switchTrack} aria-hidden="true" />
      </button>
      {asking && <p className={styles.visuallyHidden} role="status">Looking up the most played replies at {COMMON_REPLY_RANGE}…</p>}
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
