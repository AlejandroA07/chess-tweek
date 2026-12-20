// An engine line stepped through on the Game Review's board. Moved from GameReview.tsx.
import { type BarEvaluation } from '../../shared/chess/EvaluationBar'
import { playUci } from '../../shared/chess/boardPosition'
import { type EngineLine, type GameReview as Review, type JudgedMove } from './reviewData'

/** An engine line being stepped through on the board instead of the game. */
export type LineView = { ply: number; source: 'best' | 'reply'; step: number }

export type ResolvedLine = {
  view: LineView
  finding: JudgedMove
  line: EngineLine
  firstPly: number
  moves: string[]
  fens: string[]
}

/**
 * The engine line of a finding as playable positions: the best line from the position before the
 * mistake, or the opponent's best reply line from the position after it. Only the moves the server
 * could replay ({@code pvSan}) are used.
 */
export function resolveLine(view: LineView, finding: JudgedMove, plies: Review['plies']): ResolvedLine | null {
  const line = view.source === 'best' ? finding.before[0] : finding.after[0]
  if (!line || line.pvSan.length === 0) return null
  const start = view.source === 'best' ? finding.fenBefore : plies[finding.ply - 1]?.fen
  if (!start) return null
  const fens = [start]
  const moves: string[] = []
  for (const uci of line.pv.slice(0, line.pvSan.length)) {
    const next = playUci(fens[fens.length - 1], uci)
    if (next === null) break
    fens.push(next)
    moves.push(uci)
  }
  return {
    view: { ...view, step: Math.max(0, Math.min(moves.length, view.step)) },
    finding,
    line,
    firstPly: view.source === 'best' ? finding.ply : finding.ply + 1,
    moves,
    fens,
  }
}

/** White's expected score and engine score at the end of an engine line, for the evaluation bar. */
export function lineEvaluation(line: ResolvedLine): BarEvaluation {
  // Line scores are from the side to move at the line's start position.
  const startsWithWhite = line.firstPly % 2 === 1
  const sideToMove = 2 * line.line.win + line.line.draw
  const sign = startsWithWhite ? 1 : -1
  return {
    whiteExpected: startsWithWhite ? sideToMove : 2_000 - sideToMove,
    whiteCp: line.line.cp === null ? null : line.line.cp * sign,
    whiteMate: line.line.mate === null ? null : line.line.mate * sign,
  }
}
