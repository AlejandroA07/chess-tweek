// One stored game's card in a Games list: its information and a link to its view
// (docs/specs/game-test-mode.md, "Game cards"). Analysis starts in the game's view, not here.
import styles from './GamesLibrary.module.css'
import { openingLabel, sourceLabel, type AnalysisVersionSummary, type CatalogGame } from './gameCatalog'
import { type AnalysisJob } from './analysis'
import { DeleteGame } from './DeleteGame'
import { FavoriteStar } from './FavoriteStar'
import { gameKey } from './gameRef'
import { originState, type GameListOrigin } from './gameListOrigin'
import { Link } from 'react-router'
import { formatDate, formatOpponent, formatRating, formatRatingChange, opponentType, severityCounts, titleCase } from './gameCardText'

/** A stored game: who, when, the opening, its analysis and a star. Clicking it opens the game. */
export function GameCard({
  game,
  origin,
  currentJob,
  favorite,
  starring,
  onFavorite,
  onDeleted,
  onSessionFailure,
}: {
  game: CatalogGame
  /** The list and filters the card is shown in, which the game's view leads back to. */
  origin: GameListOrigin
  /** This game's analysis, while it runs or once it ended with the list open. */
  currentJob: AnalysisJob | null
  /** Whether the game is a favorite; null while the favorites are unknown. */
  favorite: boolean | null
  /** Whether a star change is being saved; every star waits until then. */
  starring: boolean
  onFavorite: () => void
  onDeleted: () => void
  onSessionFailure: (failure: 'not_connected') => void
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
    >
      <div className={styles.cardHeading}>
        <span className={styles.result} data-result={game.result}>{result}</span>
        <span className={styles.cardMeta}>
          <span className={styles.source} data-source={game.source}>{sourceLabel(game.source)}</span>
          <span>{formatDate(game.playedAt)}</span>
          {favorite !== null && <FavoriteStar favorite={favorite} opponent={game.opponent.name} busy={starring} onToggle={onFavorite} />}
        </span>
      </div>
      <h3>{opening}</h3>
      {game.analysis.puzzlesSolved && <p className={styles.solved}>Puzzles solved</p>}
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
      {/* Covers the card, so a click anywhere but the star and Delete opens the game. */}
      <Link className={styles.openGame} to={`/games/${gameKey(game)}`} state={originState(origin)}>
        <span className={styles.visuallyHidden}>Open game against {game.opponent.name}</span>
      </Link>
      {game.analysis.eligible ? (
        <div className={styles.analysisGroup} role="group" aria-label="Analysis status">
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
      ) : (
        <p className={styles.analysis} data-eligible="false">
          Catalog only — analysis unavailable
        </p>
      )}
      <div className={styles.cardActions}>
        <DeleteGame game={game} onDeleted={onDeleted} onSessionFailure={onSessionFailure} />
      </div>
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
