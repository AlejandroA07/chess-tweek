// The Game Review's header, side tabs, and side summary. Moved from GameReview.tsx.
import styles from './GameReview.module.css'
import { type AnalysisPerspective } from './analysis'
import { type GameReview as Review, type Phase, type PhaseStatistics, type ReviewSide, type Severity } from './reviewData'
import type { GameSource } from './gameRef'
import { openingLabel } from './gameCatalog'
import { Link, useLocation } from 'react-router'
import { originState, readOrigin } from './gameListOrigin'
import { gameList } from './gameLists'
import { routePath } from '../../shared/ui/routePath'
import type { ImportedGameDetail } from '../imported/importApi'
import { IMPORTED, importHref } from '../imported/importedRoutes'
import { playerText } from '../imported/importText'
import { formatDate, PHASE_TEXT, sideText, titleCase } from './reviewText'

/** The list the game was opened from, with its filters, or else the Games Dashboard; an imported game's import. */
export function useBackTarget(source: GameSource, imported: ImportedGameDetail | null) {
  const origin = readOrigin(useLocation().state)
  if (source === 'import' && imported === null) return { to: routePath(IMPORTED), state: null, title: 'Imported' }
  if (imported !== null) return { to: routePath(importHref(imported.importId)), state: null, title: imported.importTitle }
  if (origin === null) return { to: '/games', state: null, title: 'Games' }
  const list = gameList(origin.list)
  return { to: routePath(list.href), state: originState(origin), title: list.title }
}

export function BackLink({ source, imported = null }: { source: GameSource; imported?: ImportedGameDetail | null }) {
  const { to, state, title } = useBackTarget(source, imported)
  return <Link className={styles.backLink} to={to} state={state}>Back to {title}</Link>
}

export function ReviewHeader({ review, imported, compact = false }: {
  review: Review
  /** What an imported game's PGN said; null for any other game, and until it is read. */
  imported: ImportedGameDetail | null
  /** In a column beside the board instead of across the page. */
  compact?: boolean
}) {
  const { game } = review
  if (game.source === 'import') return <ImportedHeader review={review} imported={imported} compact={compact} />
  const opponent = game.opponent.title ? `${game.opponent.title} ${game.opponent.name}` : game.opponent.name
  return (
    <header className={styles.header} data-compact={compact}>
      <BackLink source={game.source} />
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

/** An imported game by its two players: neither is the owner. */
function ImportedHeader({ review, imported, compact }: { review: Review; imported: ImportedGameDetail | null; compact: boolean }) {
  const { game } = review
  const facts = imported === null ? [] : [imported.game.playedOn, imported.game.event].filter((fact) => fact !== null)
  // The catalog names no opening for an import; the moves do.
  const opening = game.opening ?? review.openings.at(-1) ?? null
  return (
    <header className={styles.header} data-compact={compact}>
      <BackLink source={game.source} imported={imported} />
      {imported !== null && imported.game.result !== '*' && <p className={styles.result}>{imported.game.result}</p>}
      {game.analysis.puzzlesSolved && <p className={styles.solved}>Puzzles solved</p>}
      <h2 className={styles.title}>
        <span>{imported === null ? 'White' : playerText(imported.game.white, imported.game.whiteRating)}</span>
        <span className={styles.versus}>vs</span>
        <span>{imported === null ? 'Black' : playerText(imported.game.black, imported.game.blackRating)}</span>
      </h2>
      {facts.length > 0 && <p className={styles.meta}>{facts.join(' · ')}</p>}
      <p className={styles.meta}>
        {opening === null ? 'No named opening' : openingLabel(opening)}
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
          {sideText(review.game, side)}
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
  canRedo,
  onAnalyze,
  onTest,
}: {
  review: Review
  locked: boolean
  /** How many puzzles Test mode has; null before the analysis or while they are unknown. */
  puzzles: number | null
  /** Whether the Mac's own Stockfish works, so it can redo what the built-in one made. */
  canRedo: boolean
  onAnalyze: (perspective: AnalysisPerspective) => void
  onTest: () => void
}) {
  const mine = analyzed(review, 'my_moves')
  const theirs = analyzed(review, 'opponent_moves')
  const perspective: AnalysisPerspective | null = mine && theirs ? null
    : mine ? 'opponent_moves' : theirs ? 'my_moves' : 'both'
  const redoMine = canRedo && review.myMoves?.browserMade === true
  const redoTheirs = canRedo && review.opponentMoves?.browserMade === true
  const redo: AnalysisPerspective | null = redoMine && redoTheirs ? 'both'
    : redoMine ? 'my_moves' : redoTheirs ? 'opponent_moves' : null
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
          {perspective === 'both' ? 'Analyze' : `Analyze ${sideText(review.game, perspective)}`}
        </button>
      )}
      {redo !== null && (
        <button type="button" className={styles.secondaryButton} disabled={locked} onClick={() => onAnalyze(redo)}>
          {redo === 'both' ? 'Analyze again' : `Analyze ${sideText(review.game, redo)} again`}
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
        {sideText(review.game, selected.side)}{review.game.source === 'import' ? '' : ` · ${titleCase(selected.analyzedColor)}`} · {selected.engineName}
        {' · '}analyzed {formatDate(selected.completedAt)}
      </p>
      {(selected.side === 'my_moves' ? review.myMoves : review.opponentMoves)?.browserMade === true && (
        <p className={styles.note}>
          Made by the smaller built-in Stockfish. You can analyze it again once Stockfish on your Mac works.
        </p>
      )}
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
