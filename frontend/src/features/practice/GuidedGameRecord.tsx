// The record of a Guided Game, with saving and stopping. Moved from GuidedGame.tsx.
import { useState } from 'react'
import { saveGame, stopGame, TITLE_MAX_LENGTH, type GuidedGame as Game } from './guidedGameApi'
import { failureText, ownerMoveNote, plyNumber, replyNote } from './guidedGameText'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import styles from './ThinkingPractice.module.css'

/** The game's moves, each of the owner's with a take-back; saving the game with a title, and stopping it. */
export function GameRecord({
  game,
  busy,
  onGame,
  onTakeBack,
  onSessionFailure,
}: {
  game: Game
  /** Another action is under way. */
  busy: boolean
  onGame: (game: Game) => void
  /** Takes back the owner's move at a ply and every move after it. */
  onTakeBack: (ply: number) => void
  onSessionFailure: SessionFailure
}) {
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

  return (
    <section className={`${styles.panel} ${styles.compact}`} aria-labelledby="game-record-title">
      <h3 id="game-record-title">The game</h3>
      {game.moves.length === 0 ? <p>No moves yet.</p> : (
        <ol className={styles.gameMoves}>
          {game.moves.map((move) => {
            const note = replyNote(move, game)
            const name = `${plyNumber(move.ply, game.startFen)}${move.san}`
            return (
              <li key={move.ply}>
                <span className={styles.move}>{name}</span>
                {move.byOwner && <span>{ownerMoveNote(move.attempts)}</span>}
                {note !== '' && <span>{note}</span>}
                {move.ply < game.openingPlies && <span>from your game</span>}
                {move.byOwner && move.ply >= game.openingPlies && (
                  <button
                    className={styles.textButton}
                    type="button"
                    disabled={busy}
                    aria-label={`Take back ${name} and play again from before it`}
                    onClick={() => onTakeBack(move.ply)}
                  >
                    Take back
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      )}
      {/* Saving and stopping on one row, the note under it (owner request, 2026-12-10). */}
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
      {!game.saved && (
        <small className={styles.reason}>Unless you save it, the game is discarded when you leave this page or go to the starting position.</small>
      )}
      {saveError !== null && <p className={styles.error} role="alert">{saveError}</p>}
      {stopError !== null && <p className={styles.error} role="alert">{stopError}</p>}
    </section>
  )
}
