// What Guided Game says about the game under the moves. Moved from GuidedGame.tsx.
import type { CatalogGame } from '../games/gameCatalog'
import type { GameReview } from '../games/reviewData'
import type { GuidedGame as Game } from './guidedGameApi'
import { plyNumber } from '../../shared/chess/moveCount'
import { gameTitle, resultSentence } from './guidedGameText'
import { firstMistake, type Turn } from './guidedGamePosition'
import styles from './ThinkingPractice.module.css'

/**
 * What is said under the move on the board, only when there is something to say: the result of a
 * finished game, the owner's game opened on the board, or a move taken back here.
 */
export function GameStatus({
  game,
  turn,
  chosen,
  review,
  index,
  onChooseAnother,
}: {
  game: Game | null
  turn: Turn
  chosen: CatalogGame | null
  review: GameReview | null
  index: number
  onChooseAnother: () => void
}) {
  const mistake = review === null ? null : firstMistake(review)
  const moveName = (ply: number) => review === null ? '' : `${plyNumber(ply - 1, review.initialFen)}${review.plies[ply - 1].san}`
  const over = turn === 'over' && game !== null
  const retried = game !== null && turn === 'owner' && game.retriedHere.length > 0
  if (!over && chosen === null && !retried) return null
  return (
    <section className={`${styles.panel} ${styles.compact}`} aria-labelledby="game-status-title">
      {over && (
        <>
          <h3 id="game-status-title">Game over{game.title ? `: ${game.title}` : ''}</h3>
          <p className={styles.result}>{resultSentence(game)}</p>
        </>
      )}
      {chosen !== null && (
        <>
          <h3 id="game-status-title">{gameTitle(chosen)}</h3>
          {review === null ? <p role="status">Loading your game…</p> : (
            <p>
              {index === 0 ? 'The starting position' : `After ${moveName(index)}`}.
              {mistake !== null && index === mistake.ply - 1 && ` Just before your first mistake, ${moveName(mistake.ply)} (${mistake.label}).`}
              {' '}Step through it with the board&rsquo;s buttons or the arrow keys.
            </p>
          )}
          <button className={styles.textButton} type="button" onClick={onChooseAnother}>Back to the starting position</button>
        </>
      )}
      {retried && (
        <>
          <h3 id="game-status-title">Move taken back</h3>
          <p>
            You took back a move here. Before, you played{' '}
            <span className={styles.move}>{game.retriedHere.map((attempt) => attempt.moveSan).join(', ')}</span>.
            Stockfish&rsquo;s review of {game.retriedHere.length === 1 ? 'it' : 'them'} appears again after your next move here.
          </p>
        </>
      )}
    </section>
  )
}
