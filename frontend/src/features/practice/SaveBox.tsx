// The box behind the Save button: the moves on the board as a game or as a repertoire
// (docs/specs/explorer.md, "Saving").
import { useState } from 'react'
import { Link } from 'react-router'
import { MAX_START_MOVES, newRepertoireHref } from '../openings/repertoireRoutes'
import { routePath } from '../../shared/ui/routePath'
import { saveGame, stopGame, TITLE_MAX_LENGTH, type GuidedGame as Game } from './guidedGameApi'
import { failureText } from './guidedGameText'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import { useBoardPopover } from '../../shared/ui/useBoardPopover'
import styles from './ThinkingPractice.module.css'

export function SaveBox({ id, within, game, onStart, line, onGame, onClose, onSessionFailure }: {
  id: string
  /** The element that holds this box and the button that opens it. */
  within: HTMLElement | null
  /** The game on the board, or null while it shows only moves to start from. */
  game: Game | null
  /** Starts a game with the line on the board, before its first own move; null when there is no line. */
  onStart: (() => Promise<Game | null>) | null
  /** The moves up to the position on the board, in UCI; null when they do not begin at the normal start. */
  line: readonly string[] | null
  onGame: (game: Game) => void
  onClose: () => void
  onSessionFailure: SessionFailure
}) {
  const boxRef = useBoardPopover(id, within, onClose)
  return (
    <section id={id} ref={boxRef} className={`${styles.compact} ${styles.settingsBox}`} role="dialog" aria-label="Save" tabIndex={-1}>
      <SaveGame game={game} onStart={onStart} onGame={onGame} onSessionFailure={onSessionFailure} />
      <section className={styles.saveGame} aria-labelledby="save-repertoire-title">
        <h3 id="save-repertoire-title">As a repertoire</h3>
        {line === null ? <p className={styles.reason}>A repertoire needs moves from the normal starting position.</p>
          : line.length > MAX_START_MOVES
            ? <p className={styles.reason}>A repertoire can begin after at most {MAX_START_MOVES / 2} moves by each side. Go back to an earlier position.</p>
            : (
              <>
                <p className={styles.reason}>Begins at the position on the board, after these moves.</p>
                <Link className={styles.secondaryLink} to={routePath(newRepertoireHref(line))}>New repertoire</Link>
              </>
            )}
      </section>
    </section>
  )
}

/** Saving a game with a title, and stopping it. */
function SaveGame({ game, onStart, onGame, onSessionFailure }: {
  game: Game | null
  onStart: (() => Promise<Game | null>) | null
  onGame: (game: Game) => void
  onSessionFailure: SessionFailure
}) {
  const [title, setTitle] = useState(game?.title ?? '')
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [confirmStop, setConfirmStop] = useState(false)
  const [stopError, setStopError] = useState<string | null>(null)
  const trimmed = title.trim()

  const save = async () => {
    setState('saving')
    setSaveError(null)
    // A line that is only looked at becomes a game first. It is shown once it is saved.
    const started = game === null && onStart !== null ? await onStart() : null
    const saving = game ?? started
    if (saving === null) {
      setState('idle')
      return
    }
    try {
      onGame(await saveGame(saving.id, trimmed === '' ? null : trimmed))
      setState('saved')
    } catch (failure) {
      if (started !== null) onGame(started)
      setState('idle')
      if (reportSessionFailure(failure, onSessionFailure)) return
      setSaveError(failureText(failure, 'The game could not be saved.'))
    }
  }

  const stop = async (id: number) => {
    setStopError(null)
    try {
      onGame(await stopGame(id))
      setConfirmStop(false)
    } catch (failure) {
      if (reportSessionFailure(failure, onSessionFailure)) return
      setStopError('The game could not be stopped. Try again.')
    }
  }

  return (
    <section className={styles.saveGame} aria-labelledby="save-game-title">
      <h3 id="save-game-title">{game?.saved === true ? 'Saved game' : 'As a game'}</h3>
      {/* Saving and stopping on one row (owner request, 2026-12-10). */}
      <div className={styles.recordFooter}>
        {game?.saved === true ? (
          <p className={styles.reason} role="status">
            {state === 'saved' ? 'Saved. ' : 'This game is saved. '}
            It stays in Games, under Practice Games, until you delete it.
          </p>
        ) : game === null && onStart === null ? (
          <p className={styles.reason}>Play a move on the board first.</p>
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
        {game !== null && game.phase !== 'finished' && (confirmStop ? (
          <>
            <button className={styles.textButton} type="button" onClick={() => void stop(game.id)}>Stop the game</button>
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
