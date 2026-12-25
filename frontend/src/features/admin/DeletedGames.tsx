import { useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import styles from './AdminChessCom.module.css'
import listStyles from './DeletedGames.module.css'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { DELETED_PAGE_SIZE, DeletedGameError, loadDeletedGames, restoreGame, type DeletedGame } from '../games/deletedGames'
import { sourceLabel } from '../games/gameCatalog'
import { gameKey } from '../games/gameRef'

type SessionReport = (failure: 'not_connected') => void

const DELETED_GAMES = ['games', 'deleted'] as const

function reportLostSession(error: unknown, report: SessionReport) {
  if (error instanceof DeletedGameError && error.code === 'not_connected') report('not_connected')
}

/** Settings' list of deleted games, each to restore (docs/specs/game-test-mode.md, decision 6). */
export function DeletedGames({ onSessionFailure }: { onSessionFailure: SessionReport }) {
  const queryClient = useQueryClient()
  const [offset, setOffset] = useState(0)
  const [restoring, setRestoring] = useState<string | null>(null)
  const [message, setMessage] = useState<{ failed: boolean; text: string } | null>(null)
  const query = useQuery({
    queryKey: [...DELETED_GAMES, offset],
    queryFn: ({ signal }) => loadDeletedGames(offset, signal),
    placeholderData: keepPreviousData,
  })
  useReadFailure(query, reportLostSession, onSessionFailure, ignoreFailure)
  const page = query.data
  // Restoring the last game of a page leaves it empty; step back to the page before.
  if (page !== undefined && !query.isPlaceholderData && page.games.length === 0 && offset > 0) {
    setOffset(Math.max(0, offset - DELETED_PAGE_SIZE))
  }

  const restore = async (game: DeletedGame) => {
    setRestoring(gameKey(game))
    setMessage(null)
    try {
      await restoreGame(game)
      setMessage({ failed: false, text: `The game against ${game.opponentName} is back in Games. Analyze it again to get its puzzles.` })
      await queryClient.invalidateQueries({ queryKey: DELETED_GAMES })
    } catch (error) {
      reportLostSession(error, onSessionFailure)
      setMessage({ failed: true, text: 'The game could not be restored. Try again.' })
    } finally {
      setRestoring(null)
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="deleted-games-title">
      <p className={styles.eyebrow}>Game sources</p>
      <h2 id="deleted-games-title">Deleted games</h2>
      <p className={styles.muted}>
        Getting games skips the games you deleted. Restore puts a game back in Games without its
        earlier analysis, notes, and puzzles.
      </p>
      {query.isPending && <p className={styles.muted} role="status">Loading deleted games…</p>}
      {query.isError && page === undefined && (
        <p className={styles.muted} role="alert">
          Deleted games could not be loaded.{' '}
          <button className={styles.secondaryButton} type="button" onClick={() => void query.refetch()}>Try again</button>
        </p>
      )}
      {page !== undefined && page.total === 0 && <p className={styles.muted}>No deleted games.</p>}
      {page !== undefined && page.games.length > 0 && (
        <ul className={listStyles.games}>
          {page.games.map((game) => (
            <li key={gameKey(game)}>
              <span>
                <strong>vs {game.opponentName}</strong>
                <span className={listStyles.facts}>
                  {sourceLabel(game.source)} · played {dateText(game.playedAt)} · deleted {dateText(game.deletedAt)}
                </span>
              </span>
              <button
                className={styles.secondaryButton}
                type="button"
                disabled={restoring !== null}
                aria-label={`Restore game against ${game.opponentName}, played ${dateText(game.playedAt)}`}
                onClick={() => void restore(game)}
              >
                Restore
              </button>
            </li>
          ))}
        </ul>
      )}
      {page !== undefined && page.total > DELETED_PAGE_SIZE && (
        <div className={styles.actions}>
          <button className={styles.secondaryButton} type="button" disabled={offset === 0} onClick={() => setOffset(offset - DELETED_PAGE_SIZE)}>
            Previous
          </button>
          <button
            className={styles.secondaryButton}
            type="button"
            disabled={offset + DELETED_PAGE_SIZE >= page.total}
            onClick={() => setOffset(offset + DELETED_PAGE_SIZE)}
          >
            Next
          </button>
        </div>
      )}
      <p className={styles.muted} role={message?.failed ? 'alert' : 'status'}>{message?.text}</p>
    </section>
  )
}

function dateText(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' })
}
