// One stored game's card in a Games list, with its analysis status and actions. Moved from
// GamesLibrary.tsx.
import { useRef, useState } from 'react'
import styles from './GamesLibrary.module.css'
import { openingLabel, sourceLabel, type AnalysisVersionSummary, type CatalogGame } from './gameCatalog'
import { type AnalysisJob, type AnalysisPerspective } from './analysis'
import { FavoriteStar } from './FavoriteStar'
import { gameKey } from './gameRef'
import { Link } from 'react-router'
import { formatDate, formatOpponent, formatRating, formatRatingChange, opponentType, severityCounts, titleCase } from './gameCardText'

/** A stored game: who, when, the opening, its analysis, a star, and selection for analysis. */
export function GameCard({
  game,
  selected,
  onSelectionChange,
  currentJob,
  analysisLocked,
  onAnalyze,
  favorite,
  starring,
  onFavorite,
}: {
  game: CatalogGame
  selected: boolean
  onSelectionChange: () => void
  currentJob: AnalysisJob | null
  analysisLocked: boolean
  onAnalyze: (perspective: AnalysisPerspective) => void
  /** Whether the game is a favorite; null while the favorites are unknown. */
  favorite: boolean | null
  /** Whether a star change is being saved; every star waits until then. */
  starring: boolean
  onFavorite: () => void
}) {
  const result = titleCase(game.result)
  const opponentName = game.opponent.title
    ? `${game.opponent.title} ${game.opponent.name}`
    : game.opponent.name
  const opening = game.opening
    ? openingLabel(game.opening)
    : 'Opening unavailable'

  return (
    <article
      className={styles.gameCard}
      aria-label={`${result} against ${game.opponent.name}`}
      data-selected={selected}
    >
      <label className={styles.selectionToggle} data-eligible={game.analysis.eligible}>
        <input
          type="checkbox"
          checked={selected}
          disabled={!game.analysis.eligible}
          aria-label={game.analysis.eligible
            ? `Select game against ${game.opponent.name}`
            : `${game.opponent.name} cannot be selected because analysis is unavailable`}
          onChange={onSelectionChange}
        />
        <span>{game.analysis.eligible ? 'Select game' : 'Selection unavailable'}</span>
      </label>
      <div className={styles.cardHeading}>
        <span className={styles.result} data-result={game.result}>{result}</span>
        <span className={styles.cardMeta}>
          <span className={styles.source} data-source={game.source}>{sourceLabel(game.source)}</span>
          <span>{formatDate(game.playedAt)}</span>
          {favorite !== null && <FavoriteStar favorite={favorite} opponent={game.opponent.name} busy={starring} onToggle={onFavorite} />}
        </span>
      </div>
      <h3>{opening}</h3>
      <p className={styles.opponent}>vs {opponentName}</p>
      <p className={styles.rating}>
        {formatOpponent(game)} · You {formatRating(game.ownerRating)}
        {formatRatingChange(game.ownerRatingChange)}
      </p>
      <dl className={styles.details}>
        <div>
          <dt>Moves</dt>
          <dd>{game.moves}</dd>
        </div>
        <div>
          <dt>Color</dt>
          <dd>{titleCase(game.ownerColor)}</dd>
        </div>
        <div>
          <dt>Clock</dt>
          <dd>{game.timeControl.label} {titleCase(game.speed)}</dd>
        </div>
        <div>
          <dt>Game</dt>
          <dd>{game.rated ? 'Rated' : 'Casual'}</dd>
        </div>
        <div>
          <dt>Opponent</dt>
          <dd>{opponentType(game)}</dd>
        </div>
      </dl>
      <Link
        className={styles.openGame}
        to={`/games/${gameKey(game)}`}
        aria-label={`Open game against ${game.opponent.name}`}
      >
        Open Game
      </Link>
      {game.analysis.eligible ? (
        <>
          <div className={styles.analysisGroup} aria-label="Analysis status">
            <AnalysisBadge
              side="My moves"
              version={game.analysis.myMoves}
              job={currentJob !== null && currentJob.perspective !== 'opponent_moves' ? currentJob : null}
            />
            <AnalysisBadge
              side="Opponent moves"
              version={game.analysis.opponentMoves}
              job={currentJob !== null && currentJob.perspective !== 'my_moves' ? currentJob : null}
            />
          </div>
          <AnalysisActions
            game={game}
            locked={analysisLocked}
            onAnalyze={onAnalyze}
          />
        </>
      ) : (
        <p className={styles.analysis} data-eligible="false">
          Catalog only — analysis unavailable
        </p>
      )}
    </article>
  )
}

function AnalysisBadge({
  side,
  version,
  job,
}: {
  side: string
  version: AnalysisVersionSummary | null
  job: AnalysisJob | null
}) {
  if (job?.state === 'running') {
    return <p className={styles.analysis} data-analysis="running">{side} · Analyzing…</p>
  }
  const failed = job?.state === 'failed'
    ? <span className={styles.analysisFailure}>Last analysis failed. Nothing was saved.</span>
    : null
  if (version === null) {
    return (
      <p className={styles.analysis} data-analysis={failed ? 'failed' : undefined}>
        {side} · Not analyzed
        {failed}
      </p>
    )
  }
  return (
    <p className={styles.analysis} data-analysis={failed ? 'failed' : 'analyzed'}>
      {side} · Analyzed
      <span className={styles.analysisCounts}>{severityCounts(version)}</span>
      {!version.currentProfile && (
        <span className={styles.analysisProfile}>Earlier engine profile</span>
      )}
      {failed}
    </p>
  )
}

/**
 * Offers only the sides without a stored analysis: a completed side is never analyzed again. The
 * More control appears only while both sides are missing, for Opponent Moves and Both Sides.
 */
function AnalysisActions({
  game,
  locked,
  onAnalyze,
}: {
  game: CatalogGame
  locked: boolean
  onAnalyze: (perspective: AnalysisPerspective) => void
}) {
  const [moreOpen, setMoreOpen] = useState(false)
  const moreButton = useRef<HTMLButtonElement | null>(null)
  const optionsId = `analysis-options-${game.source}-${game.id}`
  const myMovesMissing = game.analysis.myMoves === null
  const opponentMovesMissing = game.analysis.opponentMoves === null

  if (!myMovesMissing && !opponentMovesMissing) {
    return null
  }

  const choose = (perspective: AnalysisPerspective) => {
    setMoreOpen(false)
    onAnalyze(perspective)
  }
  const primary: AnalysisPerspective = myMovesMissing ? 'my_moves' : 'opponent_moves'
  const hasMore = myMovesMissing && opponentMovesMissing

  return (
    <div className={styles.analysisActions}>
      <div className={styles.analysisButtons}>
        <button
          type="button"
          className={styles.analyzeButton}
          disabled={locked}
          onClick={() => choose(primary)}
          aria-label={`Analyze ${primary === 'my_moves' ? 'my' : 'opponent'} moves against ${game.opponent.name}`}
        >
          {primary === 'my_moves' ? 'Analyze My Moves' : 'Analyze Opponent Moves'}
        </button>
        {hasMore && (
          <button
            ref={moreButton}
            type="button"
            className={styles.moreButton}
            disabled={locked}
            aria-expanded={moreOpen}
            aria-controls={moreOpen ? optionsId : undefined}
            aria-label={`More analysis options for the game against ${game.opponent.name}`}
            onClick={() => setMoreOpen((open) => !open)}
          >
            More
          </button>
        )}
      </div>
      {hasMore && moreOpen && !locked && (
        <div
          id={optionsId}
          className={styles.moreOptions}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setMoreOpen(false)
              moreButton.current?.focus()
            }
          }}
        >
          <button type="button" onClick={() => choose('opponent_moves')}>
            Analyze Opponent Moves
          </button>
          <button type="button" onClick={() => choose('both')}>
            Analyze Both Sides
          </button>
        </div>
      )}
      {locked && <p className={styles.analysisNote}>Available when the current analysis finishes.</p>}
    </div>
  )
}
