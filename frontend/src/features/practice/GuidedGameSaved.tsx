// The owner's saved Guided Games, each reopening on the board. Moved from GuidedGame.tsx.
import { useState } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import type { SavedGames } from './guidedGameApi'
import { savedGameHref } from './guidedGameRoute'
import { opponentName, savedSummary, sideName } from './guidedGameText'
import styles from './ThinkingPractice.module.css'

/** The saved games with a confirmed Delete; `onDelete` resolves true once a game is deleted. */
export function SavedGuidedGames({
  state,
  games,
  onRetry,
  onDelete,
}: {
  state: 'loading' | 'ready' | 'failed'
  games: SavedGames | null
  onRetry: () => void
  onDelete: (id: number) => Promise<boolean>
}) {
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null)
  // The game being deleted: its buttons wait, so a second press cannot send a second delete.
  const [deleting, setDeleting] = useState<number | null>(null)
  const remove = async (id: number) => {
    if (deleting !== null) return
    setDeleting(id)
    try {
      if (await onDelete(id)) setConfirmDelete(null)
    } finally {
      setDeleting(null)
    }
  }
  return (
    <section className={styles.panel} aria-labelledby="saved-games-title">
      <h3 id="saved-games-title">Saved games</h3>
      {state === 'loading' && <p>Loading saved games…</p>}
      {state === 'failed' && (
        <div role="alert">
          <p>Saved games could not be loaded.</p>
          <button className={styles.textButton} type="button" onClick={onRetry}>Try again</button>
        </div>
      )}
      {state === 'ready' && games !== null && games.games.length === 0 && <p>No saved games yet. Save one in Practice positions, with the settings button beside the board.</p>}
      {state === 'ready' && games !== null && games.games.length > 0 && (
        <ul className={styles.positionList}>
          {games.games.map((entry) => (
            <li key={entry.id}>
              <Link to={routePath(savedGameHref(entry.id))}>{entry.title ?? `Game as ${sideName(entry.ownerSide)} against ${opponentName(entry.opponent, entry.rating)}`}</Link>
              <span>{savedSummary(entry)}</span>
              {confirmDelete === entry.id ? (
                <span className={styles.actions}>
                  <button className={styles.textButton} type="button" disabled={deleting === entry.id}
                    onClick={() => void remove(entry.id)}>
                    {deleting === entry.id ? 'Deleting…' : 'Delete this game'}
                  </button>
                  <button className={styles.textButton} type="button" disabled={deleting === entry.id}
                    onClick={() => setConfirmDelete(null)}>
                    Keep it
                  </button>
                </span>
              ) : (
                <button className={styles.textButton} type="button" onClick={() => setConfirmDelete(entry.id)}>
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
