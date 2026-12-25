// One finding of the Game Review and the moves of its engine lines. Moved from GameReview.tsx.
import styles from './GameReview.module.css'
import { tacticLabel } from './coach'
import { type JudgedMove, type Severity } from './reviewData'
import { afterScore, formatLineScore, moveLabel, PHASE_TEXT, SEVERITY_TEXT, timePressureText } from './reviewText'
import { type LineView } from './reviewLines'

/** The numbered moves of an engine line as buttons; step k shows the position after move k. */
export function LineMoves({
  firstPly,
  sans,
  step,
  onSelect,
  label,
  limit,
}: {
  firstPly: number
  sans: string[]
  step: number | null
  onSelect: (step: number) => void
  label: string
  limit?: number
}) {
  const shown = limit === undefined ? sans : sans.slice(0, limit)
  return (
    <ol className={styles.lineMoves} aria-label={label}>
      {shown.map((san, offset) => {
        const ply = firstPly + offset
        const number = ply % 2 === 1 ? `${Math.ceil(ply / 2)}. ` : offset === 0 ? `${Math.ceil(ply / 2)}… ` : ''
        return (
          <li key={offset}>
            <button
              type="button"
              aria-current={step === offset + 1 ? 'step' : undefined}
              onClick={() => onSelect(offset + 1)}
              aria-label={moveLabel(ply, san)}
            >
              {number}{san}
            </button>
          </li>
        )
      })}
    </ol>
  )
}

/** One judged move: its severity, phase, Stockfish's better line, and its answer to the move. */
export function FindingCard({
  finding,
  secondsLeft,
  selected,
  activeLine,
  onView,
  onOpenLine,
}: {
  finding: JudgedMove
  /** The time left when the owner began this move in time pressure, or null. */
  secondsLeft: number | null
  selected: boolean
  activeLine: LineView | null
  onView: () => void
  onOpenLine: (source: LineView['source'], step: number) => void
}) {
  const severity = finding.label as Exclude<Severity, 'none'>
  const mover = finding.ply % 2 === 1 ? 'white' : 'black'
  const best = finding.before[0]
  const reply = finding.after[0]
  const bestSan = finding.bestMoveSan ?? finding.bestMove
  return (
    <li className={styles.finding} data-severity={severity} data-selected={selected}>
      <div className={styles.findingHeading}>
        <span className={styles.severity}>{SEVERITY_TEXT[severity]}</span>
        <span className={styles.notation}>{moveLabel(finding.ply, finding.san)}</span>
        <span className={styles.phase}>{PHASE_TEXT[finding.phase]}</span>
      </div>
      {secondsLeft !== null && <p className={styles.hurriedNote}>{timePressureText(secondsLeft)}</p>}
      {finding.tactics.length > 0 && (
        <ul className={styles.tactics} aria-label="Tactic labels">
          {finding.tactics.map((tactic) => (
            <li key={`${tactic.theme}-${tactic.kind}`}>{tacticLabel(tactic)}</li>
          ))}
        </ul>
      )}
      <dl className={styles.findingFacts}>
        <div>
          <dt>Played</dt>
          <dd className={styles.notation}>{finding.san}</dd>
        </div>
        <div>
          <dt>Best</dt>
          <dd className={styles.notation}>{bestSan}</dd>
        </div>
        <div>
          <dt>Loss</dt>
          <dd>{(finding.loss / 20).toFixed(1)} pts</dd>
        </div>
        <div>
          <dt>Expected score</dt>
          <dd>{Math.round(finding.expectedBefore / 20)}% → {Math.round(finding.expectedAfter / 20)}%</dd>
        </div>
        {best && (
          <div>
            <dt>Engine (White)</dt>
            <dd className={styles.notation}>
              {formatLineScore(best, mover)} → {afterScore(finding, mover)}
            </dd>
          </div>
        )}
      </dl>
      {finding.mateEvent !== 'none' && (
        <p className={styles.mateEvent}>
          {finding.mateEvent === 'missed_mate' ? 'Missed a forced mate.' : 'Allowed a forced mate.'}
        </p>
      )}
      <div className={styles.findingActions}>
        <button
          type="button"
          className={styles.secondaryButton}
          aria-pressed={selected && activeLine === null}
          onClick={onView}
          aria-label={`View mistake ${moveLabel(finding.ply, finding.san)}`}
        >
          View Mistake
        </button>
        {best && best.pvSan.length > 0 && (
          <button
            type="button"
            className={styles.secondaryButton}
            aria-pressed={activeLine?.source === 'best'}
            onClick={() => onOpenLine('best', 1)}
            aria-label={`Show best move ${moveLabel(finding.ply, bestSan)}`}
          >
            Best Move: <span className={styles.notation}>{bestSan}</span>
          </button>
        )}
      </div>
      {best && best.pvSan.length > 0 && (
        <details className={styles.engineLine} open={activeLine !== null || undefined}>
          <summary>Show Engine Lines</summary>
          <p className={styles.lineTitle}>Best line</p>
          <LineMoves
            firstPly={finding.ply}
            sans={best.pvSan}
            step={activeLine?.source === 'best' ? activeLine.step : null}
            onSelect={(step) => onOpenLine('best', step)}
            label={`Best line for ${moveLabel(finding.ply, finding.san)}`}
            limit={16}
          />
          {reply && reply.pvSan.length > 0 && (
            <>
              <p className={styles.lineTitle}>After {finding.san}: the opponent’s best reply</p>
              <LineMoves
                firstPly={finding.ply + 1}
                sans={reply.pvSan}
                step={activeLine?.source === 'reply' ? activeLine.step : null}
                onSelect={(step) => onOpenLine('reply', step)}
                label={`Reply line after ${moveLabel(finding.ply, finding.san)}`}
                limit={16}
              />
            </>
          )}
        </details>
      )}
    </li>
  )
}
