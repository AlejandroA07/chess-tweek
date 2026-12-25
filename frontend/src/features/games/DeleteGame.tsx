import { useEffect, useId, useRef, useState } from 'react'
import styles from './DeleteGame.module.css'
import { deleteGame, DeletedGameError } from './deletedGames'
import type { ImportedGameDetail } from '../imported/importApi'
import type { CatalogGame } from './gameCatalog'

/** Deletes one stored game after a confirmation (docs/specs/game-test-mode.md, decision 6). */
export function DeleteGame({
  game,
  imported = null,
  onDeleted,
  onSessionFailure,
}: {
  game: CatalogGame
  /** The players of an imported game, which has no owner's side. */
  imported?: ImportedGameDetail | null
  onDeleted: () => void
  onSessionFailure: (failure: 'not_connected') => void
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const isImport = game.source === 'import'
  const name = !isImport ? `the game against ${game.opponent.name}`
    : imported === null ? 'this game' : `the game ${imported.game.white} – ${imported.game.black}`

  // The confirmation takes focus at its safest control; closing it returns focus to Delete.
  const wasConfirming = useRef(false)
  useEffect(() => {
    if (confirming) keepRef.current?.focus()
    else if (wasConfirming.current) deleteRef.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      await deleteGame(game)
    } catch (failure) {
      const code = failure instanceof DeletedGameError ? failure.code : 'unavailable'
      // A game that is already gone is as deleted as the owner asked.
      if (code !== 'not_found') {
        if (code === 'not_connected') onSessionFailure(code)
        setBusy(false)
        setConfirming(false)
        setError(code === 'analysis_busy'
          ? 'This game is being analyzed. Cancel the analysis or wait for it to finish, then delete the game.'
          : 'The game could not be deleted. Nothing has changed; try again.')
        return
      }
    }
    onDeleted()
  }

  return (
    <div className={styles.delete}>
      {confirming ? (
        <div className={styles.confirm} role="group" aria-labelledby={titleId}>
          <p id={titleId}>
            <strong>Delete {name}?</strong> {isImport
              ? 'This also deletes its analysis and its puzzles. It cannot be restored; to have it back, import it again.'
              : 'This also deletes its analysis, your notes, and its puzzles with their training results. You can restore the game in Settings, but not the rest.'}
          </p>
          <div className={styles.actions}>
            <button ref={keepRef} type="button" disabled={busy} onClick={() => setConfirming(false)}>Keep game</button>
            <button type="button" className={styles.danger} disabled={busy} onClick={() => void remove()}>Delete game</button>
          </div>
        </div>
      ) : (
        <button
          ref={deleteRef}
          type="button"
          aria-label={isImport ? 'Delete this game' : `Delete game against ${game.opponent.name}`}
          onClick={() => {
            setError(null)
            setConfirming(true)
          }}
        >
          Delete
        </button>
      )}
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
    </div>
  )
}
