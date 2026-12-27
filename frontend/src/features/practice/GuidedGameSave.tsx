// Saving and stopping a Guided Game. Moved from GuidedGame.tsx.
import { useState } from 'react'
import { saveGame, stopGame, TITLE_MAX_LENGTH, type GuidedGame as Game } from './guidedGameApi'
import { failureText } from './guidedGameText'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import styles from './ThinkingPractice.module.css'

/**
 * Saving a game with a title, and stopping it, folded away until asked for: playing a move records
 * nothing the owner has to deal with (owner request, 2026-12-27). A saved game says that it is kept.
 */
export function SaveGame({
  game,
  onGame,
  onSessionFailure,
}: {
  game: Game
  onGame: (game: Game) => void
  onSessionFailure: SessionFailure
}) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState(game.title ?? '')
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [confirmStop, setConfirmStop] = useState(false)
  const [stopError, setStopError] = useState<string | null>(null)
  const trimmed = title.trim()

  const save = async () => {
    setState('saving')
    setSaveError(null)
    try {
      onGame(await saveGame(game.id, trimmed === '' ? null : trimmed))
      setState('saved')
    } catch (failure) {
      setState('idle')
      if (reportSessionFailure(failure, onSessionFailure)) return
      setSaveError(failureText(failure, 'The game could not be saved.'))
    }
  }

  const stop = async () => {
    setStopError(null)
    try {
      onGame(await stopGame(game.id))
      setConfirmStop(false)
    } catch (failure) {
      if (reportSessionFailure(failure, onSessionFailure)) return
      setStopError('The game could not be stopped. Try again.')
    }
  }

  if (!game.saved && !open) {
    return (
      <div className={styles.compact}>
        <button className={styles.textButton} type="button" onClick={() => setOpen(true)}>Save or stop this game</button>
      </div>
    )
  }
  return (
    <section className={`${styles.panel} ${styles.compact}`} aria-labelledby="save-game-title">
      <h3 id="save-game-title">{game.saved ? 'Saved game' : 'Save or stop this game'}</h3>
      {/* Saving and stopping on one row (owner request, 2026-12-10). */}
      <div className={styles.recordFooter}>
        {game.saved ? (
          <p className={styles.reason} role="status">
            {state === 'saved' ? 'Saved. ' : 'This game is saved. '}
            It stays in Games, under Practice Games, until you delete it.
          </p>
        ) : (
          <>
            <label className={styles.field}>
              <span>Title (optional)</span>
              <input type="text" value={title} maxLength={TITLE_MAX_LENGTH} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <button
              className={styles.secondaryButton}
              type="button"
              disabled={state === 'saving'}
              onClick={() => void save()}
            >
              {state === 'saving' ? 'Saving…' : 'Save this game'}
            </button>
          </>
        )}
        {game.phase !== 'finished' && (confirmStop ? (
          <>
            <button className={styles.textButton} type="button" onClick={() => void stop()}>Stop the game</button>
            <button className={styles.textButton} type="button" onClick={() => setConfirmStop(false)}>Keep playing</button>
          </>
        ) : (
          <button className={styles.textButton} type="button" onClick={() => setConfirmStop(true)}>Stop</button>
        ))}
      </div>
      {saveError !== null && <p className={styles.error} role="alert">{saveError}</p>}
      {stopError !== null && <p className={styles.error} role="alert">{stopError}</p>}
    </section>
  )
}
