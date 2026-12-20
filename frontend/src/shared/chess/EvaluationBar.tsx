import type { BoardOrientation } from './ChessBoard'
import styles from './EvaluationBar.module.css'

/** White's expected score (0–2000, from win, draw, and loss chances) and Stockfish's score from White's side. */
export type BarEvaluation = { whiteExpected: number; whiteCp: number | null; whiteMate: number | null }

/**
 * The vertical evaluation bar beside a board: White's share of the expected score, with the score
 * at the end of the side it favors. Used by the Game Review and the playthrough.
 */
export function EvaluationBar({ evaluation, orientation }: {
  evaluation: BarEvaluation
  orientation: BoardOrientation
}) {
  const whitePercent = evaluation.whiteExpected / 20
  const score = barScore(evaluation)
  const whiteAhead = evaluation.whiteExpected >= 1000
  // The score sits at the end of the bar belonging to the side it favors.
  const scoreAtBottom = whiteAhead === (orientation === 'white')
  return (
    <div
      className={styles.evalBar}
      data-orientation={orientation}
      role="img"
      aria-label={`Evaluation bar: ${score} for White, White's expected score ${Math.round(whitePercent)} percent.`}
      data-testid="evaluation-bar"
    >
      <div className={styles.evalWhite} style={{ height: `${whitePercent}%` }} />
      <span className={styles.evalScore} data-position={scoreAtBottom ? 'bottom' : 'top'} data-side={whiteAhead ? 'white' : 'black'}>
        {score}
      </span>
    </div>
  )
}

function barScore(evaluation: BarEvaluation) {
  const engine = formatEngineScore(evaluation.whiteCp, evaluation.whiteMate)
  if (engine !== null) return engine
  // The game ended on the board: no engine score, only the result.
  if (evaluation.whiteExpected === 2_000) return '1-0'
  if (evaluation.whiteExpected === 0) return '0-1'
  return '½-½'
}

/** A score from White's side in the technical notation, such as "+0.4" or "#−3"; null without one. */
export function formatEngineScore(cp: number | null, mate: number | null) {
  if (mate !== null) return mate > 0 ? `#${mate}` : `#−${Math.abs(mate)}`
  if (cp === null) return null
  const pawns = (cp / 100).toFixed(1)
  return cp > 0 ? `+${pawns}` : cp < 0 ? `−${pawns.slice(1)}` : '0.0'
}
