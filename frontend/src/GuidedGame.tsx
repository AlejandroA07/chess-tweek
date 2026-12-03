import { useCallback, useEffect, useRef, useState } from 'react'
import { InteractiveChessBoard } from './ChessBoard'
import {
  commitMove,
  deleteGame,
  GameRequestError,
  keepMove,
  loadGame,
  loadSavedGames,
  requestReply,
  retryMove,
  saveGame,
  startGame,
  stopGame,
  type Attempt,
  type GuidedGame as Game,
  type Review,
  type SavedGames,
  type Side,
} from './guidedGameApi'
import { RoutinePanel, useRoutineForm } from './RoutineForm'
import styles from './ThinkingPractice.module.css'
import type { RoutineStep } from './thinkingPracticeApi'
import {
  answerText,
  lineText,
  moveText,
  reportSessionFailure,
  type ConnectionState,
  type SessionFailure,
} from './thinkingPracticeParts'

export const GUIDED_GAME = '#/training/thinking/game'
const RATING_STORAGE_KEY = 'chess-tweek.guided-game.rating'
const SIDE_STORAGE_KEY = 'chess-tweek.guided-game.side'

/** The link that reopens a saved game. */
export function savedGameHref(id: number) {
  return `${GUIDED_GAME}/${id}`
}

/**
 * Unsaved games waiting to be discarded after their page was left. A development double render
 * leaves and returns at once, so the discard waits a moment and is cancelled by the return.
 */
const pendingDiscards = new Map<number, ReturnType<typeof setTimeout>>()

export function GuidedGame({
  connectionState,
  routine,
  gameId,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  routine: RoutineStep[]
  /** A saved game to reopen, or null for the start screen. */
  gameId: number | null
  onSessionFailure: SessionFailure
}) {
  const connected = connectionState === 'connected'
  const [game, setGame] = useState<Game | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed' | 'missing'>(gameId === null ? 'ready' : 'loading')

  useEffect(() => {
    if (gameId === null || !connected) return
    let active = true
    loadGame(gameId)
      .then((loaded) => {
        if (!active) return
        setGame(loaded)
        setLoadState('ready')
      })
      .catch((error: unknown) => {
        if (!active || reportSessionFailure(error, onSessionFailure)) return
        setLoadState(error instanceof GameRequestError && error.code === 'not_found' ? 'missing' : 'failed')
      })
    return () => {
      active = false
    }
  }, [gameId, connected, onSessionFailure])

  // An unsaved game is discarded when its page is left (owner decision, 2026-12-03).
  const unsaved = useRef(false)
  unsaved.current = game !== null && !game.saved
  const currentId = game?.id ?? null
  useEffect(() => {
    if (currentId === null) return
    const scheduled = pendingDiscards.get(currentId)
    if (scheduled !== undefined) clearTimeout(scheduled)
    pendingDiscards.delete(currentId)
    const discard = () => {
      if (unsaved.current) void deleteGame(currentId, true).catch(() => undefined)
    }
    window.addEventListener('pagehide', discard)
    return () => {
      window.removeEventListener('pagehide', discard)
      pendingDiscards.set(currentId, setTimeout(() => {
        pendingDiscards.delete(currentId)
        discard()
      }, 100))
    }
  }, [currentId])

  if (!connected) {
    return (
      <div className={styles.page}>
        <GameHero />
        <p className={styles.notice} role="status">
          Guided Game needs a Lichess connection, because it keeps your game and answers on this computer for your account.
        </p>
      </div>
    )
  }
  if (loadState === 'loading') {
    return (
      <section className={styles.panel} aria-live="polite">
        <p className={styles.eyebrow}>Thinking Practice</p>
        <h2>Loading the game…</h2>
      </section>
    )
  }
  if (loadState === 'missing' || loadState === 'failed') {
    return (
      <section className={styles.panel}>
        <p className={styles.eyebrow}>Guided Game</p>
        <h2>{loadState === 'missing' ? 'That game is not available' : 'The game could not be loaded'}</h2>
        <p>{loadState === 'missing' ? 'It may have been deleted, or it was never saved.' : 'Nothing has changed; try again later.'}</p>
        <a className={styles.secondaryLink} href={GUIDED_GAME}>Return to Guided Game</a>
      </section>
    )
  }
  if (game === null) {
    return <GameSetup onStarted={setGame} onSessionFailure={onSessionFailure} />
  }
  return (
    <PlayView
      game={game}
      routine={routine}
      onGame={setGame}
      onNewGame={() => setGame(null)}
      onSessionFailure={onSessionFailure}
    />
  )
}

function GameHero() {
  return (
    <>
      <a className={styles.backLink} href="#/training/thinking">Back to Thinking Practice</a>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>Thinking Practice</p>
        <h2>Guided Game</h2>
        <p>
          An untimed game against Stockfish on this computer. Before each of your moves, work
          through Read, Choose, Test, and Verify. After you commit a move, Stockfish reviews it;
          you keep it or try again from the same position. Nothing here is timed.
        </p>
      </section>
    </>
  )
}

function GameSetup({
  onStarted,
  onSessionFailure,
}: {
  onStarted: (game: Game) => void
  onSessionFailure: SessionFailure
}) {
  const [saved, setSaved] = useState<SavedGames | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [side, setSide] = useState<Side>(() => storedSide())
  const [rating, setRating] = useState<string>(() => storedRating())
  const [starting, setStarting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null)

  const load = useCallback(async () => {
    try {
      const loaded = await loadSavedGames()
      setSaved(loaded)
      setRating((current) => current === '' ? String(loaded.ratings.standard) : current)
      setState('ready')
    } catch (error) {
      if (reportSessionFailure(error, onSessionFailure)) return
      setState('failed')
    }
  }, [onSessionFailure])

  useEffect(() => {
    void load()
  }, [load])

  const limits = saved?.ratings ?? { lowest: 1320, highest: 3190, standard: 1500 }
  const value = Number(rating)
  const ratingError = rating.trim() === '' || !Number.isInteger(value)
    ? 'Enter a whole number.'
    : value < limits.lowest || value > limits.highest
      ? `Choose a rating from ${limits.lowest} to ${limits.highest}.`
      : null

  const start = async () => {
    if (ratingError !== null || starting) return
    setStarting(true)
    setMessage(null)
    try {
      remember(SIDE_STORAGE_KEY, side)
      remember(RATING_STORAGE_KEY, String(value))
      onStarted(await startGame(side, value))
    } catch (error) {
      setStarting(false)
      if (reportSessionFailure(error, onSessionFailure)) return
      setMessage('The game could not be started. Nothing has changed; try again.')
    }
  }

  const remove = async (id: number) => {
    try {
      await deleteGame(id)
      setConfirmDelete(null)
      await load()
    } catch (error) {
      if (reportSessionFailure(error, onSessionFailure)) return
      setMessage('The game could not be deleted. Try again.')
    }
  }

  return (
    <div className={styles.page}>
      <GameHero />
      <section className={styles.panel} aria-labelledby="game-setup-title">
        <h3 id="game-setup-title">New game</h3>
        <fieldset className={styles.rangeFields}>
          <legend>You play</legend>
          {(['white', 'black'] as const).map((option) => (
            <label key={option} className={styles.check}>
              <input type="radio" name="guided-game-side" checked={side === option} onChange={() => setSide(option)} />
              {option === 'white' ? 'White' : 'Black'}
            </label>
          ))}
        </fieldset>
        <div className={styles.rangeFields}>
          <label className={styles.field}>
            <span>Stockfish rating</span>
            <input
              type="number"
              inputMode="numeric"
              min={limits.lowest}
              max={limits.highest}
              value={rating}
              aria-describedby="game-rating-help"
              onChange={(event) => setRating(event.target.value)}
            />
          </label>
          <small id="game-rating-help">
            From {limits.lowest} to {limits.highest}; {limits.standard} by default. Stockfish
            deliberately plays weaker moves to match it. Your own moves are still judged at full strength.
          </small>
          {ratingError !== null && <p className={styles.error} role="alert">{ratingError}</p>}
        </div>
        <p className={styles.reason}>
          A game is discarded when you leave this page, unless you save it.
        </p>
        {message !== null && <p className={styles.error} role="alert">{message}</p>}
        <div className={styles.actions}>
          <button
            className={styles.primaryButton}
            type="button"
            disabled={ratingError !== null || starting}
            onClick={() => void start()}
          >
            {starting ? 'Starting…' : 'Start game'}
          </button>
        </div>
      </section>
      <section className={styles.panel} aria-labelledby="saved-games-title">
        <h3 id="saved-games-title">Saved games</h3>
        {state === 'loading' && <p>Loading saved games…</p>}
        {state === 'failed' && (
          <div role="alert">
            <p>Saved games could not be loaded.</p>
            <button className={styles.textButton} type="button" onClick={() => void load()}>Retry</button>
          </div>
        )}
        {state === 'ready' && saved !== null && saved.games.length === 0 && <p>No saved games yet.</p>}
        {state === 'ready' && saved !== null && saved.games.length > 0 && (
          <ul className={styles.positionList}>
            {saved.games.map((entry) => (
              <li key={entry.id}>
                <a href={savedGameHref(entry.id)}>{entry.title ?? `Game as ${sideName(entry.ownerSide)} against ${entry.rating}`}</a>
                <span>{savedSummary(entry)}</span>
                {confirmDelete === entry.id ? (
                  <span className={styles.actions}>
                    <button className={styles.textButton} type="button" onClick={() => void remove(entry.id)}>
                      Delete this game
                    </button>
                    <button className={styles.textButton} type="button" onClick={() => setConfirmDelete(null)}>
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
    </div>
  )
}

function PlayView({
  game,
  routine,
  onGame,
  onNewGame,
  onSessionFailure,
}: {
  game: Game
  routine: RoutineStep[]
  onGame: (game: Game) => void
  onNewGame: () => void
  onSessionFailure: SessionFailure
}) {
  const [message, setMessage] = useState<string | null>(null)

  /** Reloads the game after a stale request, for example from another tab. */
  const refresh = useCallback(async () => {
    try {
      onGame(await loadGame(game.id))
      setMessage('The game had already moved on, perhaps in another tab. It is shown as it is now.')
    } catch (error) {
      if (reportSessionFailure(error, onSessionFailure)) return
      setMessage('The game could not be loaded. Try again.')
    }
  }, [game.id, onGame, onSessionFailure])

  return (
    <div className={styles.page}>
      <a className={styles.backLink} href="#/training/thinking">Back to Thinking Practice</a>
      <header className={styles.positionHeader}>
        <p className={styles.eyebrow}>Guided Game</p>
        <h2>{game.title ?? `You play ${sideName(game.ownerSide)} against Stockfish ${game.rating}`}</h2>
      </header>
      {message !== null && <p className={styles.notice} role="status">{message}</p>}
      {game.phase === 'owner_to_move' && (
        <OwnerTurn
          key={`${game.id}-${game.ply}-${game.retriedHere.length}`}
          game={game}
          routine={routine}
          onGame={onGame}
          onStale={() => void refresh()}
          onSessionFailure={onSessionFailure}
        />
      )}
      {game.phase === 'review' && game.pending !== null && (
        <ReviewTurn
          key={`${game.id}-${game.ply}-${game.pending.attemptNumber}`}
          game={game}
          pending={game.pending}
          routine={routine}
          onGame={onGame}
          onStale={() => void refresh()}
          onSessionFailure={onSessionFailure}
        />
      )}
      {game.phase === 'engine_to_move' && (
        <EngineTurn
          key={`${game.id}-${game.ply}`}
          game={game}
          onGame={onGame}
          onStale={() => void refresh()}
          onSessionFailure={onSessionFailure}
        />
      )}
      {game.phase === 'finished' && (
        <div className={styles.workspace}>
          <div className={styles.board} data-active-board>
            <InteractiveChessBoard
              fen={game.fen}
              orientation={game.ownerSide}
              label="The final position. Play moves to explore; nothing is saved."
              disabled={false}
              solution={null}
              initialLastMove={game.lastMove}
              onMove={() => true}
            />
          </div>
          <section className={styles.panel} data-state="feedback" aria-labelledby="game-over-title">
            <h3 id="game-over-title">Game over</h3>
            <p className={styles.result}>{resultSentence(game)}</p>
          </section>
        </div>
      )}
      <GameRecord game={game} onGame={onGame} onNewGame={onNewGame} onSessionFailure={onSessionFailure} />
    </div>
  )
}

function GameFacts({ game }: { game: Game }) {
  const opponent = game.ownerSide === 'white' ? 'Black' : 'White'
  return (
    <dl className={styles.facts}>
      <div>
        <dt>You play</dt>
        <dd>{sideName(game.ownerSide)}</dd>
      </div>
      <div>
        <dt>Stockfish rating</dt>
        <dd className={styles.move}>{game.rating}</dd>
      </div>
      <div>
        <dt>{game.lastMoveSan === null ? 'Position' : `${opponent} just played`}</dt>
        <dd className={styles.move}>
          {game.lastMoveSan === null || game.previousFen === null ? 'Starting position' : moveText(game.previousFen, game.lastMoveSan)}
        </dd>
      </div>
    </dl>
  )
}

function OwnerTurn({
  game,
  routine,
  onGame,
  onStale,
  onSessionFailure,
}: {
  game: Game
  routine: RoutineStep[]
  onGame: (game: Game) => void
  onStale: () => void
  onSessionFailure: SessionFailure
}) {
  const retried = game.retriedHere
  const form = useRoutineForm({
    draftKey: `guided-game.${game.id}-${game.ply}-${retried.length}`,
    routine,
    allowMoveNotSure: false,
    initialAnnouncement: game.lastMoveSan === null
      ? 'Your move. Step 1 of 4: Read'
      : `Stockfish played ${game.lastMoveSan}. Step 1 of 4: Read`,
    focusFirstStep: game.ply > 0 || retried.length > 0,
  })
  const [committing, setCommitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const commit = async () => {
    if (!form.ready || form.candidate === null || committing) return
    setCommitting(true)
    setError(null)
    try {
      const updated = await commitMove(game, form.mostHelp, form.finalAnswers(), form.candidate)
      form.clearDraft()
      onGame(updated)
    } catch (failure) {
      setCommitting(false)
      if (reportSessionFailure(failure, onSessionFailure)) return
      if (failure instanceof GameRequestError && failure.code === 'stale') {
        form.clearDraft()
        onStale()
        return
      }
      setError(failureText(failure, 'Your move could not be saved.'))
    }
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.board} data-active-board>
        <InteractiveChessBoard
          fen={game.fen}
          orientation={game.ownerSide}
          label={`Guided Game: you play ${game.ownerSide}. Choosing a move marks it as your tentative move.`}
          disabled={committing}
          solution={null}
          initialLastMove={game.lastMove}
          arrow={form.candidate}
          onMove={(move) => {
            form.chooseMove(move)
            return false
          }}
        />
      </div>
      <div className={styles.side}>
        <p className={styles.visuallyHidden} aria-live="polite">
          {committing ? 'Stockfish is reviewing your move.' : form.announcement}
        </p>
        <RoutinePanel
          form={form}
          idPrefix="game"
          error={error}
          committing={committing}
          readyReason={committing ? 'Stockfish is reviewing your move…' : 'Stockfish reviews your move after you commit it.'}
          onCommit={() => void commit()}
          header={(
            <>
              <GameFacts game={game} />
              {retried.length > 0 && (
                <p className={styles.notice}>
                  You are trying this move again. Before, you played{' '}
                  <span className={styles.move}>{retried.map((attempt) => attempt.moveSan).join(', ')}</span>.
                  Stockfish&rsquo;s review of {retried.length === 1 ? 'it' : 'them'} appears again after you commit this move.
                </p>
              )}
            </>
          )}
        />
      </div>
    </div>
  )
}

function ReviewTurn({
  game,
  pending,
  routine,
  onGame,
  onStale,
  onSessionFailure,
}: {
  game: Game
  pending: Attempt
  routine: RoutineStep[]
  onGame: (game: Game) => void
  onStale: () => void
  onSessionFailure: SessionFailure
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headingRef.current?.focus(), [])

  const act = async (action: (game: Game) => Promise<Game>) => {
    setBusy(true)
    setError(null)
    try {
      onGame(await action(game))
    } catch (failure) {
      setBusy(false)
      if (reportSessionFailure(failure, onSessionFailure)) return
      if (failure instanceof GameRequestError && failure.code === 'stale') {
        onStale()
        return
      }
      setError(failureText(failure, 'That could not be saved.'))
    }
  }

  const review = pending.review
  return (
    <div className={styles.workspace}>
      <div className={styles.board} data-active-board>
        <InteractiveChessBoard
          fen={game.fen}
          orientation={game.ownerSide}
          label="Your move on the board, with Stockfish's line to step through. Play moves to explore; nothing is saved."
          disabled={busy}
          solution={null}
          initialLastMove={game.lastMove}
          line={[pending.move, ...(review?.answerLine ?? [])]}
          onMove={() => true}
        />
      </div>
      <div className={styles.side}>
        <section className={styles.panel} data-state="feedback" aria-labelledby="game-review-title">
          <h3 id="game-review-title" ref={headingRef} tabIndex={-1}>Stockfish&rsquo;s review</h3>
          {review !== null && <ReviewDetails game={game} move={pending.moveSan} review={review} />}
          <ol className={styles.referenceSteps}>
            {routine.filter((step) => pending.answers[step.key] !== undefined).map((step) => (
              <li key={step.key}>
                <h4>{step.title}</h4>
                <p className={styles.yourAnswer}><strong>Your answer: </strong>{answerText(pending.answers[step.key])}</p>
              </li>
            ))}
          </ol>
          {game.retriedHere.length > 0 && (
            <div className={styles.given}>
              <h4>Your earlier tries here</h4>
              <ul>
                {game.retriedHere.map((attempt) => (
                  <li key={attempt.attemptNumber}>
                    <span className={styles.move}>{attempt.moveSan}</span>
                    {attempt.review !== null && `: ${labelWord(attempt.review)}`}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {error !== null && <p className={styles.error} role="alert">{error}</p>}
          <div className={styles.actions}>
            <button className={styles.primaryButton} type="button" disabled={busy} onClick={() => void act(keepMove)}>
              Keep my move
            </button>
            <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => void act(retryMove)}>
              Retry from before it
            </button>
          </div>
          <p className={styles.reason}>
            A retried move stays in the game&rsquo;s record, so the game shows that it was retried.
          </p>
        </section>
      </div>
    </div>
  )
}

function ReviewDetails({ game, move, review }: { game: Game; move: string; review: Review }) {
  const better = review.bestLineSan[0]
  return (
    <>
      <p className={styles.result} data-result={review.label === 'none' ? 'checked_answer' : 'not_checked'}>
        {reviewSentence(move, review)}
      </p>
      <dl className={styles.referenceMoves}>
        <div>
          <dt>{better === move ? 'Stockfish’s line' : 'Stockfish preferred'}</dt>
          <dd className={styles.move}>{lineText(game.fen, review.bestLineSan)}</dd>
        </div>
        {review.answerLineSan.length > 0 && (
          <div>
            <dt>After your move</dt>
            <dd className={styles.move}>{lineText(numberingAfterOwnerMove(game), review.answerLineSan)}</dd>
          </div>
        )}
      </dl>
    </>
  )
}

function EngineTurn({
  game,
  onGame,
  onStale,
  onSessionFailure,
}: {
  game: Game
  onGame: (game: Game) => void
  onStale: () => void
  onSessionFailure: SessionFailure
}) {
  const [error, setError] = useState<string | null>(null)
  const [thinking, setThinking] = useState(false)
  const asked = useRef(false)

  const ask = useCallback(async () => {
    setThinking(true)
    setError(null)
    try {
      onGame(await requestReply(game))
    } catch (failure) {
      setThinking(false)
      if (reportSessionFailure(failure, onSessionFailure)) return
      if (failure instanceof GameRequestError && failure.code === 'stale') {
        onStale()
        return
      }
      setError(failureText(failure, 'Stockfish could not move.'))
    }
  }, [game, onGame, onStale, onSessionFailure])

  // Stockfish is asked once when its turn comes; the server refuses a repeated request.
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    void ask()
  }, [ask])

  return (
    <div className={styles.workspace}>
      <div className={styles.board} data-active-board>
        <InteractiveChessBoard
          fen={game.fen}
          orientation={game.ownerSide}
          label="Stockfish is to move. The position stays on the board while it thinks."
          disabled
          solution={null}
          initialLastMove={game.lastMove}
          onMove={() => false}
        />
      </div>
      <section className={styles.panel} aria-live="polite" aria-labelledby="engine-turn-title">
        <h3 id="engine-turn-title">Stockfish&rsquo;s move</h3>
        {thinking && <p>Stockfish ({game.rating}) is thinking…</p>}
        {error !== null && (
          <>
            <p className={styles.error} role="alert">{error}</p>
            <button className={styles.primaryButton} type="button" onClick={() => void ask()}>
              Ask Stockfish again
            </button>
          </>
        )}
      </section>
    </div>
  )
}

function GameRecord({
  game,
  onGame,
  onNewGame,
  onSessionFailure,
}: {
  game: Game
  onGame: (game: Game) => void
  onNewGame: () => void
  onSessionFailure: SessionFailure
}) {
  const [title, setTitle] = useState(game.title ?? '')
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed' | 'full'>('idle')
  const [confirmStop, setConfirmStop] = useState(false)
  const [stopError, setStopError] = useState<string | null>(null)
  const trimmed = title.trim()
  const titleError = trimmed.length > 120 ? 'A title has at most 120 characters.' : null

  const save = async () => {
    setState('saving')
    try {
      onGame(await saveGame(game.id, trimmed === '' ? null : trimmed))
      setState('saved')
    } catch (failure) {
      if (reportSessionFailure(failure, onSessionFailure)) return
      setState(failure instanceof GameRequestError && failure.code === 'too_many' ? 'full' : 'failed')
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
    <section className={styles.panel} aria-labelledby="game-record-title">
      <h3 id="game-record-title">The game</h3>
      {game.moves.length === 0 ? <p>No moves yet.</p> : (
        <ol className={styles.gameMoves}>
          {game.moves.map((move) => (
            <li key={move.ply}>
              <span className={styles.move}>{plyNumber(move.ply)}{move.san}</span>
              {move.byOwner && <span>{ownerMoveNote(move.attempts)}</span>}
            </li>
          ))}
        </ol>
      )}
      {game.saved ? (
        <p className={styles.reason} role="status">
          {state === 'saved' ? 'Saved. ' : 'This game is saved. '}
          It stays under Saved games until you delete it.
        </p>
      ) : (
        <div className={styles.rangeFields}>
          <label className={styles.field}>
            <span>Title (optional)</span>
            <input type="text" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <button
            className={styles.secondaryButton}
            type="button"
            disabled={state === 'saving' || titleError !== null}
            onClick={() => void save()}
          >
            {state === 'saving' ? 'Saving…' : 'Save this game'}
          </button>
          <small>Unless you save it, the game is discarded when you leave this page.</small>
          {titleError !== null && <p className={styles.error} role="alert">{titleError}</p>}
          {state === 'failed' && <p className={styles.error} role="alert">The game could not be saved. Try again.</p>}
          {state === 'full' && <p className={styles.error} role="alert">You keep 200 saved games already. Delete one to save this game.</p>}
        </div>
      )}
      <div className={styles.actions}>
        {game.phase !== 'finished' && (confirmStop ? (
          <>
            <button className={styles.textButton} type="button" onClick={() => void stop()}>Stop the game</button>
            <button className={styles.textButton} type="button" onClick={() => setConfirmStop(false)}>Keep playing</button>
          </>
        ) : (
          <button className={styles.textButton} type="button" onClick={() => setConfirmStop(true)}>Stop</button>
        ))}
        <button className={styles.textButton} type="button" onClick={onNewGame}>New game</button>
      </div>
      {stopError !== null && <p className={styles.error} role="alert">{stopError}</p>}
    </section>
  )
}

function ownerMoveNote(attempts: Attempt[]) {
  const kept = attempts.find((attempt) => attempt.state === 'kept')
  const retries = attempts.filter((attempt) => attempt.state === 'retried').length
  const label = kept?.review === null || kept === undefined ? '' : ` ${labelWord(kept.review)}`
  return `${label}${retries === 0 ? '' : retries === 1 ? ' (retried once)' : ` (retried ${retries} times)`}`
}

function labelWord(review: Review) {
  return review.label === 'none' ? 'no error' : review.label
}

function reviewSentence(move: string, review: Review) {
  const loss = `${review.lossPercentagePoints.toFixed(1)} percentage points`
  const mate = review.mateEvent === 'missed_mate'
    ? ' It missed a forced mate.'
    : review.mateEvent === 'allowed_mate' ? ' It allows a forced mate.' : ''
  if (review.label === 'none') return `Stockfish found no error in ${move}.${mate}`
  return `${move} is ${review.label === 'inaccuracy' ? 'an inaccuracy' : `a ${review.label}`}: your expected score fell by ${loss}.${mate}`
}

function resultSentence(game: Game) {
  if (game.result === 'stopped') return 'You stopped the game.'
  if (game.result === 'draw') return drawSentence(game.ending)
  const ownerWon = (game.result === 'white_wins') === (game.ownerSide === 'white')
  return ownerWon ? 'You won by checkmate.' : 'Stockfish won by checkmate.'
}

function drawSentence(ending: Game['ending']) {
  switch (ending) {
    case 'stalemate':
      return 'Draw by stalemate.'
    case 'insufficient_material':
      return 'Draw: neither side has enough material to mate.'
    case 'threefold_repetition':
      return 'Draw by threefold repetition.'
    case 'fifty_move_rule':
      return 'Draw by the fifty-move rule.'
    case 'move_limit':
      return 'Draw: the game reached the limit of 600 plies.'
    default:
      return 'Draw.'
  }
}

function savedSummary(entry: SavedGames['games'][number]) {
  const moves = entry.plies === 1 ? '1 move' : `${entry.plies} moves`
  const status = entry.phase === 'finished'
    ? entry.result === 'stopped' ? 'stopped' : 'finished'
    : 'in progress'
  const errors = entry.inaccuracies + entry.mistakes + entry.blunders
  const marks = errors === 0 ? 'no errors among kept moves' : `${entry.inaccuracies} inaccuracies, ${entry.mistakes} mistakes, ${entry.blunders} blunders`
  const retries = entry.retries === 0 ? '' : entry.retries === 1 ? '; 1 retry' : `; ${entry.retries} retries`
  return `${sideName(entry.ownerSide)} against ${entry.rating}; ${moves}, ${status}; ${marks}${retries}`
}

/**
 * A FEN whose side to move and move number are those after the owner's move, for numbering
 * Stockfish's line after it. Only those two fields are read, so the board is left as it was.
 */
function numberingAfterOwnerMove(game: Game) {
  const [board, side, castling, passant, halfmove, fullmove] = game.fen.split(' ')
  const nextSide = side === 'w' ? 'b' : 'w'
  const nextNumber = side === 'b' ? Number(fullmove) + 1 : Number(fullmove)
  return [board, nextSide, castling, passant, halfmove, String(nextNumber)].join(' ')
}

function plyNumber(ply: number) {
  const number = Math.floor(ply / 2) + 1
  return ply % 2 === 0 ? `${number}. ` : `${number}… `
}

function sideName(side: Side) {
  return side === 'white' ? 'White' : 'Black'
}

function failureText(failure: unknown, fallback: string) {
  if (!(failure instanceof GameRequestError)) return `${fallback} Try again.`
  switch (failure.code) {
    case 'illegal_move':
      return 'That move is not legal in this position. Choose another move.'
    case 'engine_busy':
      return 'Stockfish is busy with another task, such as a game analysis. Your answer is kept; try again in a moment.'
    case 'engine_unavailable':
      return 'Stockfish could not be started. Check it under Admin; your answer is kept.'
    case 'engine_profile_missing':
      return 'Stockfish has not been benchmarked yet. Run the benchmark under Admin first.'
    case 'engine_profile_outdated':
      return 'The installed Stockfish changed since its benchmark. Run the benchmark again under Admin.'
    case 'engine_failed':
      return 'Stockfish did not give a usable result. Your answer is kept; try again.'
    default:
      return `${fallback} Your answer is kept; try again.`
  }
}

function storedRating() {
  try {
    const value = window.localStorage.getItem(RATING_STORAGE_KEY)
    return value !== null && /^\d{3,4}$/.test(value) ? value : ''
  } catch {
    return ''
  }
}

function storedSide(): Side {
  try {
    return window.localStorage.getItem(SIDE_STORAGE_KEY) === 'black' ? 'black' : 'white'
  } catch {
    return 'white'
  }
}

function remember(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Storage is optional; the choice still applies to this game.
  }
}
