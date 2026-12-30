// Stockfish's verdict on the last move in Guided Game. Moved from GuidedGame.tsx.
import type { GameMove, GuidedGame as Game } from './guidedGameApi'
import { plyNumber } from '../../shared/chess/moveCount'
import { verdictDetail, verdictHeading } from './guidedGameText'
import { keptReview, positionBefore } from './guidedGamePosition'
import { lineText, lineTextAt, moveText, turnAfterMove } from './thinkingPracticeParts'
import styles from './ThinkingPractice.module.css'

/**
 * Stockfish's verdict on the owner's last move, or on either side's when the owner moves both,
 * shown as soon as it is played. Only an error, or
 * an OK move that was not Stockfish's first choice, is named, with the better move (owner request,
 * 2026-12-09); an error also gets its line and Stockfish's answer. Nothing else: the most played
 * moves are left of the board, and the arrows go back (owner request, 2026-12-27). Moving both
 * sides, Stockfish's answer is left out: it would be the owner's next move
 * (docs/specs/explorer.md, owner decision 6).
 */
export function LastMoveReview({ game, move, bothSides }: { game: Game; move: GameMove; bothSides: boolean }) {
  const review = keptReview(move)
  const before = positionBefore(game, move.ply)
  if (review === null) return null
  const name = `${plyNumber(move.ply, game.startFen)}${move.san}`
  const playedBest = review.bestLine[0] === move.move
  const heading = verdictHeading(name, review, playedBest)
  const error = review.label !== 'none' || review.mateEvent !== 'none'
  const detail = verdictDetail(review, bothSides ? before.split(' ')[1] === 'w' ? 'White’s' : 'Black’s' : 'Your')
  return (
    <section className={`${styles.panel} ${styles.compact}`} data-state="feedback" aria-labelledby="last-move-title">
      <div className={styles.verdict} aria-live="polite">
        {heading === null
          ? <h3 id="last-move-title" className={styles.visuallyHidden}>{name}</h3>
          : <h3 id="last-move-title">{heading}</h3>}
        {detail !== '' && <p>{detail}</p>}
        {!playedBest && (
          <dl className={styles.referenceMoves}>
            <div>
              <dt>Better was</dt>
              <dd className={styles.move}>{moveText(before, review.bestLineSan[0])}</dd>
            </div>
            {error && review.bestLineSan.length > 1 && (
              <div>
                <dt>Its line</dt>
                <dd className={styles.move}>{lineText(before, review.bestLineSan)}</dd>
              </div>
            )}
            {error && !bothSides && review.answerLineSan.length > 0 && (
              <div>
                <dt>Stockfish&rsquo;s answer to {move.san}</dt>
                <dd className={styles.move}>{lineTextAt(turnAfterMove(before), review.answerLineSan)}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
    </section>
  )
}
