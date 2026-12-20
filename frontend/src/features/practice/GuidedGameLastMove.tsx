// Stockfish's verdict on the owner's last move in Guided Game. Moved from GuidedGame.tsx.
import { useId } from 'react'
import type { GameMove, GuidedGame as Game } from './guidedGameApi'
import { plyNumber, verdictDetail, verdictHeading } from './guidedGameText'
import { positionBefore } from './guidedGamePosition'
import { CommonMoves } from './GuidedGameCommonMoves'
import { lineText, lineTextAt, moveText, turnAfterMove } from './thinkingPracticeParts'
import styles from './ThinkingPractice.module.css'

/**
 * Stockfish's verdict on the owner's last move, shown as soon as it is played. Only an error, or
 * an OK move that was not Stockfish's first choice, is named, with the better move (owner request,
 * 2026-12-09); an error also gets its line and Stockfish's answer. The move can be taken back. On
 * request, what players at 1400–1999 played there is shown beside Stockfish's two best moves.
 */
export function LastMoveReview({
  game,
  move,
  busy,
  showChoices,
  onShowChoices,
  onTakeBack,
}: {
  game: Game
  move: GameMove
  busy: boolean
  showChoices: boolean
  onShowChoices: (show: boolean) => void
  onTakeBack: (ply: number) => void
}) {
  const choicesId = useId()
  const kept = move.attempts.find((attempt) => attempt.state === 'kept')
  const before = positionBefore(game, move.ply)
  if (kept === undefined || kept.review === null) return null
  const review = kept.review
  const name = `${plyNumber(move.ply, game.startFen)}${move.san}`
  const playedBest = review.bestLine[0] === move.move
  const heading = verdictHeading(name, review, playedBest)
  const error = review.label !== 'none' || review.mateEvent !== 'none'
  const detail = verdictDetail(review)
  return (
    <section className={`${styles.panel} ${styles.compact}`} data-state="feedback" aria-labelledby="last-move-title">
      {/* The buttons come first on screen and the verdict beside them when it fits (owner request,
          2026-12-10); in the document the verdict comes first, so its heading leads the panel. */}
      <div className={styles.verdictRow}>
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
              {error && review.answerLineSan.length > 0 && (
                <div>
                  <dt>Stockfish&rsquo;s answer to {move.san}</dt>
                  <dd className={styles.move}>{lineTextAt(turnAfterMove(before), review.answerLineSan)}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
        <div className={styles.actions}>
          <button
            className={styles.primaryButton}
            type="button"
            aria-expanded={showChoices}
            aria-controls={showChoices ? choicesId : undefined}
            onClick={() => onShowChoices(!showChoices)}
          >
            Most played and Stockfish&rsquo;s best
          </button>
          <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => onTakeBack(move.ply)}>
            Take back {move.san}
          </button>
        </div>
      </div>
      {showChoices && (
        <div id={choicesId} className={styles.moveChoices}>
          <CommonMoves key={before} fen={before} played={move.move} title={`Most played before your ${name}`} onChoose={null} />
          <section className={styles.commonMovesBlock} aria-labelledby={`${choicesId}-best`}>
            <h4 id={`${choicesId}-best`}>Stockfish&rsquo;s best before your {name}</h4>
            <ol className={styles.bestMoves}>
              <li>
                <span className={styles.move}>{lineText(before, review.bestLineSan)}</span>
                {playedBest && <span className={styles.playedMark}> played</span>}
              </li>
              {review.secondLineSan.length > 0 && (
                <li>
                  <span className={styles.move}>{lineText(before, review.secondLineSan)}</span>
                  {review.secondLine[0] === move.move && <span className={styles.playedMark}> played</span>}
                </li>
              )}
            </ol>
            {review.secondLineSan.length === 0 && (
              <p className={styles.reason}>No second move from Stockfish was kept for this move.</p>
            )}
          </section>
        </div>
      )}
    </section>
  )
}
