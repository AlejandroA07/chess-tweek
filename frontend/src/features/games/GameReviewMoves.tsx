// The Game Review's move list and evaluation bar. Moved from GameReview.tsx.
import styles from './GameReview.module.css'
import { type BoardOrientation } from '../../shared/chess/ChessBoard'
import { EvaluationBar, type BarEvaluation } from '../../shared/chess/EvaluationBar'
import { type GameReview as Review, type JudgedMove } from './reviewData'
import { moveLabel, SEVERITY_SYMBOL, SEVERITY_TEXT } from './reviewText'

/** The game's moves, two to a row, each selecting its position, with severities and phase markers. */
export function MoveList({
  plies,
  index,
  judgedByPly,
  phases,
  theoryPly,
  repertoirePly,
  hurried,
  onSelect,
}: {
  plies: Review['plies']
  index: number
  judgedByPly: Map<number, JudgedMove>
  phases: Review['phases']
  /** The move that left theory, once the owner has asked. */
  theoryPly: number | null
  /** The move that left the owner's repertoire, or null. */
  repertoirePly: number | null
  /** The owner's moves made in time pressure. */
  hurried: ReadonlySet<number>
  onSelect: (index: number) => void
}) {
  const rows: { number: number; white?: Review['plies'][number]; black?: Review['plies'][number] }[] = []
  for (const ply of plies) {
    const number = Math.ceil(ply.ply / 2)
    if (ply.color === 'white' || rows.length === 0 || rows[rows.length - 1].number !== number) {
      rows.push({ number })
    }
    rows[rows.length - 1][ply.color] = ply
  }
  const phaseStartsAt = (ply: number) => {
    // A move belongs to the phase of the position it was played from (index ply - 1).
    if (phases === null) return null
    if (ply - 1 === phases.middlegameStart && ply > 1) return 'Middlegame'
    if (phases.endgameStart !== null && ply - 1 === phases.endgameStart) return 'Endgame'
    return null
  }

  const cell = (ply: Review['plies'][number] | undefined) => {
    // Holds the move's grid column when the row has no move there: the first row of a game that
    // starts with Black to move, or the last row after a White move. It is layout only.
    if (ply === undefined) return <span aria-hidden="true" />
    const judged = judgedByPly.get(ply.ply)
    const severity = judged && judged.label !== 'none' ? judged.label : null
    const leftTheory = ply.ply === theoryPly
    return (
      <button
        type="button"
        className={styles.moveButton}
        aria-current={index === ply.ply ? 'step' : undefined}
        data-severity={severity ?? undefined}
        data-left-theory={leftTheory || undefined}
        onClick={() => onSelect(ply.ply)}
        aria-label={`${moveLabel(ply.ply, ply.san)}${severity ? `, ${SEVERITY_TEXT[severity]}` : ''}${ply.ply === repertoirePly ? ', left your repertoire' : ''}${leftTheory ? ', left theory' : ''}${severity && hurried.has(ply.ply) ? ', in time pressure' : ''}`}
      >
        {ply.san}
        {severity && <span className={styles.symbol} aria-hidden="true">{SEVERITY_SYMBOL[severity]}</span>}
        {severity && hurried.has(ply.ply) && <span className={styles.hurried} aria-hidden="true" title="Time pressure">◷</span>}
      </button>
    )
  }

  return (
    <ol className={styles.moveList}>
      {rows.map((row) => {
        const firstPly = row.white?.ply ?? row.black?.ply ?? 0
        const phaseStart = phaseStartsAt(firstPly) ?? (row.black ? phaseStartsAt(row.black.ply) : null)
        const theoryHere = theoryPly !== null && (row.white?.ply === theoryPly || row.black?.ply === theoryPly)
        return (
          <li key={row.number} className={styles.moveRow}>
            {repertoirePly !== null && (row.white?.ply === repertoirePly || row.black?.ply === repertoirePly) && (
              <span className={styles.phaseMarker}>Left your repertoire</span>
            )}
            {theoryHere && <span className={styles.phaseMarker}>Left theory</span>}
            {phaseStart && <span className={styles.phaseMarker}>{phaseStart}</span>}
            <span className={styles.moveNumber}>{row.number}.</span>
            {cell(row.white)}
            {cell(row.black)}
          </li>
        )
      })}
    </ol>
  )
}

/**
 * A vertical bar beside the board, filled with White's share of the expected score at the shown
 * position. The bottom of the bar is the side at the bottom of the board. A position without its
 * own evaluation (the start or final position, depending on the analyzed side) uses the nearest
 * evaluated position before it, or after it at the start of the game.
 */
export function GameEvaluationBar({
  review,
  index,
  orientation,
  override,
}: {
  review: Review
  index: number
  orientation: BoardOrientation
  /** Shown instead of the game's evaluation, for an engine line. */
  override: BarEvaluation | null
}) {
  const evaluations = review.selected?.evaluations ?? []
  if (evaluations.length === 0) return null
  const sorted = [...evaluations].sort((a, b) => a.index - b.index)
  const evaluation: BarEvaluation = override
    ?? [...sorted].reverse().find((candidate) => candidate.index <= index)
    ?? sorted[0]
  return <EvaluationBar evaluation={evaluation} orientation={orientation} />
}
