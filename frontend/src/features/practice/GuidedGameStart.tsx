// The owner's games to start a Guided Game from. Moved from GuidedGame.tsx.
import { useId, useState } from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'
import { FavoriteStar } from '../games/FavoriteStar'
import type { CatalogGame } from '../games/gameCatalog'
import { gameKey } from '../games/gameRef'
import { requestReview, ReviewRequestError, type GameReview } from '../games/reviewData'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import type { StartGame } from './guidedGameApi'
import { gameSummary, gameTitle } from './guidedGameText'
import { firstMistake, MAX_START_PLY } from './guidedGamePosition'
import type { SessionFailure } from './thinkingPracticeParts'
import styles from './ThinkingPractice.module.css'

/** The owner's games as cards, three to a row, each opening on the board. */
export function StartGameGrid({
  title,
  empty,
  games,
  chosen,
  onChoose,
  starring,
  onFavorite,
}: {
  title: string
  empty: string
  games: StartGame[]
  chosen: CatalogGame | null
  onChoose: (game: CatalogGame) => void
  /** The key of the game whose star is being saved; every star waits until then. */
  starring: string | null
  onFavorite: (game: CatalogGame) => void
}) {
  const id = useId()
  return (
    <section className={styles.panel} aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {games.length === 0 ? <p>{empty}</p> : (
        <ul className={styles.gameGrid}>
          {games.map(({ game, favorite }) => {
            const selected = chosen !== null && gameKey(chosen) === gameKey(game)
            return (
              <li key={gameKey(game)} data-chosen={selected || undefined}>
                <button className={styles.textButton} type="button" aria-pressed={selected} onClick={() => onChoose(game)}>
                  {gameTitle(game)}
                </button>
                <span>{gameSummary(game)}</span>
                <FavoriteStar favorite={favorite} opponent={game.opponent.name} busy={starring !== null} onToggle={() => onFavorite(game)} />
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/**
 * One of the owner's games, read with the Game Review data, and the move it is stepped to: just
 * before the owner's first mistake when it opens.
 */
export function useChosenGame(game: CatalogGame | null, onSessionFailure: SessionFailure) {
  // The same read as the game's Game Review page opened without a chosen side.
  const query = useQuery({
    queryKey: ['review', game?.source ?? null, game?.id ?? null, null],
    queryFn: game === null ? skipToken : ({ signal }) => requestReview(game, null, signal),
  })
  const lostSession = useReadFailure(query, reviewSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, lostSession === true)
  const review: GameReview | 'loading' | 'failed' | null = game === null
    ? null
    : view.kind === 'ready' ? view.data : view.kind === 'error' ? 'failed' : 'loading'

  // The move the owner stepped to in this game; until they step, just before their first
  // mistake. A game can start after at most MAX_START_PLY plies, so a later mistake opens there.
  const key = game === null ? null : gameKey(game)
  const [picked, setPicked] = useState<{ game: string; index: number } | null>(null)
  const first = typeof review === 'object' && review !== null ? firstMistake(review) : null
  const index = picked !== null && picked.game === key
    ? picked.index
    : first === null ? 0 : Math.min(first.ply - 1, MAX_START_PLY)
  const setIndex = (next: number) => {
    if (key !== null) setPicked({ game: key, index: next })
  }
  return { review, index, setIndex }
}

/** Hands a lost session to the shell; true when the error was one. */
function reviewSessionFailure(error: unknown, onSessionFailure: SessionFailure) {
  if (error instanceof ReviewRequestError &&
      (error.failure === 'not_connected' || error.failure === 'session_unavailable')) {
    onSessionFailure(error.failure)
    return true
  }
  return false
}
