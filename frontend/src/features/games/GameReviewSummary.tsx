// The Game Review's header, side tabs, and side summary. Moved from GameReview.tsx.
import styles from './GameReview.module.css'
import { type AnalysisPerspective } from './analysis'
import { type GameReview as Review, type Phase, type PhaseStatistics, type ReviewSide, type Severity } from './reviewData'
import { openingLabel } from './gameCatalog'
import { Link, useLocation } from 'react-router'
import { originState, readOrigin } from './gameListOrigin'
import { gameList } from './gameLists'
import { routePath } from '../../shared/ui/routePath'
import { formatDate, PHASE_TEXT, SIDE_TEXT, titleCase } from './reviewText'

/** The list the game was opened from, with its filters, or else the Games Dashboard. */
export function useBackTarget() {
  const origin = readOrigin(useLocation().state)
  if (origin === null) return { to: '/games', state: null, title: 'Games' }
  const list = gameList(origin.list)
  return { to: routePath(list.href), state: originState(origin), title: list.title }
}

export function BackLink() {
  const { to, state, title } = useBackTarget()
  return <Link className={styles.backLink} to={to} state={state}>Back to {title}</Link>
}

export function ReviewHeader({ review }: { review: Review }) {
  const { game } = review
  const opponent = game.opponent.title ? `${game.opponent.title} ${game.opponent.name}` : game.opponent.name
  return (
    <header className={styles.header}>
      <BackLink />
      <p className={styles.result} data-result={game.result}>{titleCase(game.result)}</p>
      {game.analysis.puzzlesSolved && <p className={styles.solved}>Puzzles solved</p>}
      <h2 className={styles.title}>
        <span>You ({titleCase(game.ownerColor)}{game.ownerRating === null ? '' : `, ${game.ownerRating}`})</span>
        <span className={styles.versus}>vs</span>
        <span>{opponent}{game.opponent.rating === null ? '' : ` (${game.opponent.rating})`}</span>
      </h2>
      <p className={styles.meta}>
        {formatDate(game.playedAt)} · {game.timeControl.label} {titleCase(game.speed)} · {game.rated ? 'Rated' : 'Casual'}
      </p>
      <p className={styles.meta}>
        {game.opening ? openingLabel(game.opening) : 'Opening unavailable'}
      </p>
    </header>
  )
}

/** Which side's findings and statistics are shown. */
export function SideTabs({ review, onSelect }: { review: Review; onSelect: (side: ReviewSide) => void }) {
  const sides: ReviewSide[] = ['my_moves', 'opponent_moves']
  return (
    <div className={styles.tabs} role="tablist" aria-label="Analyzed side">
      {sides.map((side) => (
        <button
          key={side}
          type="button"
          role="tab"
          aria-selected={review.selected?.side === side}
          disabled={!analyzed(review, side)}
          onClick={() => onSelect(side)}
        >
          {SIDE_TEXT[side]}
          {!analyzed(review, side) && <span className={styles.tabNote}> · Not analyzed</span>}
        </button>
      ))}
    </div>
  )
}

/** Analyze and Test mode. A game with one side analyzed earlier is offered the other one. */
export function GameActions({
  review,
  locked,
  puzzles,
  onAnalyze,
  onTest,
}: {
  review: Review
  locked: boolean
  /** How many puzzles Test mode has; null before the analysis or while they are unknown. */
  puzzles: number | null
  onAnalyze: (perspective: AnalysisPerspective) => void
  onTest: () => void
}) {
  const mine = analyzed(review, 'my_moves')
  const theirs = analyzed(review, 'opponent_moves')
  const perspective: AnalysisPerspective | null = mine && theirs ? null
    : mine ? 'opponent_moves' : theirs ? 'my_moves' : 'both'
  return (
    <>
      {puzzles !== null && puzzles > 0 && (
        <button type="button" className={styles.primaryButton} disabled={locked} onClick={onTest}>
          Test mode: {puzzles} {puzzles === 1 ? 'puzzle' : 'puzzles'}
        </button>
      )}
      {review.game.analysis.eligible && perspective !== null && (
        <button
          type="button"
          className={mine ? styles.secondaryButton : styles.primaryButton}
          disabled={locked}
          onClick={() => onAnalyze(perspective)}
        >
          {perspective === 'both' ? 'Analyze' : `Analyze ${SIDE_TEXT[perspective]}`}
        </button>
      )}
    </>
  )
}

function analyzed(review: Review, side: ReviewSide) {
  return (side === 'my_moves' ? review.myMoves : review.opponentMoves) !== null
}

export function SideSummary({ review }: { review: Review }) {
  const selected = review.selected
  if (selected === null) return null
  const { statistics } = selected
  return (
    <div className={styles.summary}>
      <p className={styles.version}>
        {SIDE_TEXT[selected.side]} · {titleCase(selected.analyzedColor)} · {selected.engineName}
        {' · '}analyzed {formatDate(selected.completedAt)}
      </p>
      {!selected.currentProfile && (
        <p className={styles.note}>Earlier engine profile.</p>
      )}
      <dl className={styles.statistics}>
        <Stat label="Moves judged" value={statistics.moves.toString()} />
        <Stat label="Inaccuracies" value={statistics.inaccuracies.toString()} severity="inaccuracy" />
        <Stat label="Mistakes" value={statistics.mistakes.toString()} severity="mistake" />
        <Stat label="Blunders" value={statistics.blunders.toString()} severity="blunder" />
        <Stat label="Average loss" value={`${statistics.averageLoss.toFixed(1)} pts`} />
        <Stat label="Average centipawn loss" value={statistics.averageCentipawnLoss.toFixed(1)} />
      </dl>
      <div className={styles.tableScroll}>
      <table className={styles.phaseTable}>
        <caption>By phase{review.phases ? ` (${review.phases.source})` : ''}</caption>
        <thead>
          <tr>
            <th scope="col">Phase</th>
            <th scope="col">Moves</th>
            <th scope="col"><abbr title="Inaccuracies">Inacc.</abbr></th>
            <th scope="col">Mistakes</th>
            <th scope="col">Blunders</th>
            <th scope="col"><abbr title="Average expected-score loss in percentage points">Avg loss</abbr></th>
            <th scope="col"><abbr title="Average centipawn loss">ACPL</abbr></th>
          </tr>
        </thead>
        <tbody>
          {(['opening', 'middlegame', 'endgame'] as const).map((phase) => (
            <PhaseRow key={phase} phase={phase} statistics={statistics.byPhase[phase]} />
          ))}
        </tbody>
      </table>
      </div>
    </div>
  )
}

export function PhaseRow({ phase, statistics }: { phase: Phase; statistics: PhaseStatistics }) {
  return (
    <tr>
      <th scope="row">{PHASE_TEXT[phase]}</th>
      <td>{statistics.moves}</td>
      <td>{statistics.inaccuracies}</td>
      <td>{statistics.mistakes}</td>
      <td>{statistics.blunders}</td>
      <td>{statistics.moves === 0 ? '—' : statistics.averageLoss.toFixed(1)}</td>
      <td>{statistics.moves === 0 ? '—' : statistics.averageCentipawnLoss.toFixed(1)}</td>
    </tr>
  )
}

export function Stat({ label, value, severity }: { label: string; value: string; severity?: Severity }) {
  return (
    <div data-severity={severity}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
