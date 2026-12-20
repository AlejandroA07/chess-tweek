import type { GameReview, Severity } from './reviewData'

/**
 * What the stored Stockfish analysis says about one move of the game:
 * - `judged`: the analyzed side played it, so the full verdict is known.
 * - `swing`: the other side played it, so only the owner's expected score before and after it is
 *   known, from the positions evaluated around the analyzed moves (percent, 0 to 100).
 */
export type Verdict =
  | { kind: 'judged'; label: Severity; playedBest: boolean; bestSan: string; bestUci: string }
  | { kind: 'swing'; ownerBefore: number; ownerAfter: number }

/** The stored verdict on the move at `ply`, or null when the shown analysis cannot judge it. */
export function verdictFor(review: GameReview, ply: number): Verdict | null {
  const selected = review.selected
  if (selected === null || ply < 1 || ply > review.plies.length) return null
  const judged = selected.moves.find((move) => move.ply === ply)
  if (judged !== undefined) {
    return {
      kind: 'judged',
      label: judged.label,
      playedBest: judged.playedBest,
      bestSan: judged.bestMoveSan ?? judged.bestMove,
      bestUci: judged.bestMove,
    }
  }
  const before = selected.evaluations.find((evaluation) => evaluation.index === ply - 1)
  const after = selected.evaluations.find((evaluation) => evaluation.index === ply)
  if (before === undefined || after === undefined) return null
  return {
    kind: 'swing',
    ownerBefore: ownerPercent(before.whiteExpected, review.game.ownerColor),
    ownerAfter: ownerPercent(after.whiteExpected, review.game.ownerColor),
  }
}

/** White's expected score (0 to 2000) as the owner's percentage. */
function ownerPercent(whiteExpected: number, ownerColor: 'white' | 'black') {
  const white = whiteExpected / 20
  return Math.round(ownerColor === 'white' ? white : 100 - white)
}
