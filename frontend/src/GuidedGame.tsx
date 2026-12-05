import { useCallback, useEffect, useId, useRef, useState, type RefObject } from 'react'
import { boardPositionAfter } from './boardPosition'
import { BoardSteps, boardStepForKey, ChessBoard, InteractiveChessBoard, type StepTo } from './ChessBoard'
import { FavoriteStar } from './FavoriteStar'
import { FavoriteRequestError, favoriteFailureText, setFavorite } from './favoriteGames'
import type { CatalogGame } from './gameCatalog'
import { gameKey } from './gameRef'
import { CoachPanel } from './CoachPanel'
import { coachCardAfter } from './coach'
import {
  commitMove,
  deleteGame,
  GameRequestError,
  keepMove,
  loadGame,
  loadStartGames,
  loadSavedGames,
  requestReply,
  retryMove,
  saveGame,
  startFromGame,
  startGame,
  stopGame,
  TITLE_MAX_LENGTH,
  type Attempt,
  type GuidedGame as Game,
  type StartGame,
  type StartGames,
  type Review,
  type SavedGames,
  type Side,
} from './guidedGameApi'
import {
  failureText,
  labelWord,
  gameSummary,
  gameTitle,
  ownerMoveNote,
  plyNumber,
  resultSentence,
  reviewSentence,
  savedSummary,
  sideName,
} from './guidedGameText'
import { GUIDED_GAME, savedGameHref } from './guidedGameRoute'
import { requestReview, ReviewRequestError, type GameReview } from './reviewData'
import styles from './ThinkingPractice.module.css'
import type { Answer, RoutineStep, Step } from './thinkingPracticeApi'
import {
  lineText,
  lineTextAt,
  moveText,
  reportSessionFailure,
  turnAfterMove,
  type ConnectionState,
  type SessionFailure,
} from './thinkingPracticeParts'

export { GUIDED_GAME, savedGameHref } from './guidedGameRoute'

/** The Read cue before the first move of a game from the standard position, with no move to read. */
const FIRST_MOVE_READ_CUE = 'This is the starting position: what does each side want first?'

/** A checked checklist item, as the server keeps a routine answer. */
const CHECKED: Answer = { text: 'Checked', notSure: false }
const NOT_CHECKED: Answer = { text: '', notSure: true }

/**
 * Unsaved games waiting to be discarded after their page was left. A development double render
 * leaves and returns at once, so the discard waits a moment and is cancelled by the return.
 */
const pendingDiscards = new Map<number, ReturnType<typeof setTimeout>>()

/** The callbacks a game screen uses to report a changed game or a failure. */
type GameHandlers = {
  onGame: (game: Game) => void
  onStale: () => void
  onSessionFailure: SessionFailure
}

/**
 * Hands a lost session to the shell, reloads the game after a stale request, or shows what went
 * wrong; returns nothing so a caller can stop after it.
 */
function handleFailure(failure: unknown, handlers: GameHandlers, showError: (text: string) => void, fallback: string) {
  if (reportSessionFailure(failure, handlers.onSessionFailure)) return
  if (failure instanceof GameRequestError && failure.code === 'stale') {
    handlers.onStale()
    return
  }
  showError(failureText(failure, fallback))
}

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

  // An unsaved game is discarded when its page is left (owner decision, 2026-12-03). Before an
  // unfinished one is lost to a reload or a closed tab, the browser asks for confirmation.
  const unsaved = useRef(false)
  unsaved.current = game !== null && !game.saved
  const unfinished = useRef(false)
  unfinished.current = game !== null && game.phase !== 'finished'
  const currentId = game?.id ?? null
  useEffect(() => {
    if (currentId === null) return
    const scheduled = pendingDiscards.get(currentId)
    if (scheduled !== undefined) clearTimeout(scheduled)
    pendingDiscards.delete(currentId)
    const discard = () => {
      if (unsaved.current) void deleteGame(currentId, true).catch(() => undefined)
    }
    const warn = (event: BeforeUnloadEvent) => {
      if (unsaved.current && unfinished.current) event.preventDefault()
    }
    window.addEventListener('pagehide', discard)
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('pagehide', discard)
      window.removeEventListener('beforeunload', warn)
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
          Sign in with Lichess to use Guided Game: your games and answers are kept on this computer
          under your account. Nothing is played online; Stockfish runs on this computer.
        </p>
      </div>
    )
  }
  if (loadState === 'loading') {
    return (
      <section className={styles.panel} aria-live="polite">
        <p className={styles.eyebrow}>Guided Game</p>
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
      <a className={styles.backLink} href="#/training/thinking">Back to Training dashboard</a>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>Thinking Practice</p>
        <h2>Guided Game</h2>
        <p>
          An untimed game against Stockfish on this computer, from a position in one of your own
          games or from the start. Before each move, a short checklist
          reminds you of Read, Choose, Test, and Verify. Play your move on the board: Stockfish
          checks it, and the game goes on when it finds no error. After an inaccuracy, mistake, or
          blunder, you see why, then keep the move or try again from the same position.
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
  const [startGames, setStartGames] = useState<StartGames | 'loading' | 'failed'>('loading')
  // Where the game starts: in one of the owner's games, or from the standard position.
  const [from, setFrom] = useState<'game' | 'standard'>('game')
  const [chosen, setChosen] = useState<CatalogGame | null>(null)
  const [side, setSide] = useState<Side>('white')
  // The owner picks the rating for each game; it starts at the server's default every time.
  const [rating, setRating] = useState('')
  const [starting, setStarting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null)
  // The game whose star is being changed; its star waits until the change is saved.
  const [starring, setStarring] = useState<string | null>(null)
  const chosenHeading = useRef<HTMLHeadingElement>(null)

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

  useEffect(() => {
    let active = true
    loadStartGames()
      .then((loaded) => {
        if (!active) return
        setStartGames(loaded)
        if (loaded.recent.length === 0 && loaded.favorites.length === 0) setFrom('standard')
      })
      .catch((error: unknown) => {
        if (!active || reportSessionFailure(error, onSessionFailure)) return
        setStartGames('failed')
        setFrom('standard')
      })
    return () => {
      active = false
    }
  }, [onSessionFailure])

  useEffect(() => {
    if (chosen !== null) chosenHeading.current?.focus()
  }, [chosen])

  const hasGames = typeof startGames === 'object' && (startGames.recent.length > 0 || startGames.favorites.length > 0)
  const fromGame = from === 'game' && hasGames
  const limits = saved?.ratings ?? null
  const value = Number(rating)
  const ratingError = limits === null
    ? null
    : rating.trim() === '' || !Number.isInteger(value)
      ? 'Enter a whole number.'
      : value < limits.lowest || value > limits.highest
        ? `Choose a rating from ${limits.lowest} to ${limits.highest}.`
        : null
  const ready = limits !== null && ratingError === null && !starting

  const start = async (begin: () => Promise<Game>) => {
    if (!ready) return
    setStarting(true)
    setMessage(null)
    try {
      onStarted(await begin())
    } catch (error) {
      setStarting(false)
      if (reportSessionFailure(error, onSessionFailure)) return
      setMessage(error instanceof GameRequestError && error.code === 'game_not_found'
        ? 'A game cannot start there: the game may have ended at that move, or it is no longer stored. Choose another position.'
        : 'The game could not be started. Nothing has changed; try again.')
    }
  }

  /** Stars or unstars a game in both lists, and puts the star back if the change fails. */
  const toggleFavorite = async (game: CatalogGame) => {
    if (typeof startGames !== 'object' || starring !== null) return
    const key = gameKey(game)
    setStarring(key)
    setMessage(null)
    const favorite = !startGames.favorites.some((entry) => gameKey(entry.game) === key)
    const before = startGames
    const mark = (entry: StartGame) => gameKey(entry.game) === key ? { ...entry, favorite } : entry
    setStartGames({
      recent: before.recent.map(mark),
      favorites: favorite
        ? [{ game, favorite: true }, ...before.favorites]
        : before.favorites.filter((entry) => gameKey(entry.game) !== key),
    })
    try {
      await setFavorite(game, favorite)
    } catch (error) {
      setStartGames(before)
      if (error instanceof FavoriteRequestError && error.code === 'not_connected') {
        onSessionFailure('not_connected')
        return
      }
      setMessage(favoriteFailureText(error))
    } finally {
      setStarring(null)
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

  const ratingField = (
    <div className={styles.rangeFields}>
      <label className={styles.field}>
        <span>Stockfish rating</span>
        <input
          type="number"
          inputMode="numeric"
          min={limits?.lowest}
          max={limits?.highest}
          value={rating}
          disabled={limits === null}
          aria-describedby="game-rating-help"
          onChange={(event) => setRating(event.target.value)}
        />
      </label>
      <small id="game-rating-help">
        {limits === null
          ? 'Loading the rating range…'
          : `From ${limits.lowest} to ${limits.highest}; ${limits.standard} by default. Stockfish deliberately plays weaker moves to match it. Your own moves are still judged at full strength.`}
      </small>
      {ratingError !== null && <p className={styles.error} role="alert">{ratingError}</p>}
    </div>
  )

  return (
    <div className={styles.page}>
      <GameHero />
      <section className={styles.panel} aria-labelledby="game-setup-title">
        <h3 id="game-setup-title">New game</h3>
        <fieldset className={styles.lineChoice}>
          <legend>Start from</legend>
          <label className={styles.check}>
            <input
              type="radio"
              name="guided-game-start"
              checked={fromGame}
              disabled={!hasGames}
              onChange={() => setFrom('game')}
            />
            One of your games
          </label>
          <label className={styles.check}>
            <input type="radio" name="guided-game-start" checked={!fromGame} onChange={() => setFrom('standard')} />
            The standard starting position
          </label>
        </fieldset>
        {startGames === 'loading' && <p className={styles.reason}>Loading your games…</p>}
        {startGames === 'failed' && <p className={styles.reason} role="status">Your games could not be loaded; you can still start from the standard position.</p>}
        {typeof startGames === 'object' && !hasGames && (
          <p className={styles.reason}>
            No games to start from yet. Analyze your games under Games, or star one there as a favorite.
          </p>
        )}
        {ratingField}
        {message !== null && <p className={styles.error} role="alert">{message}</p>}
        {!fromGame && (
          <>
            <fieldset className={styles.rangeFields}>
              <legend>You play</legend>
              {(['white', 'black'] as const).map((option) => (
                <label key={option} className={styles.check}>
                  <input type="radio" name="guided-game-side" checked={side === option} onChange={() => setSide(option)} />
                  {sideName(option)}
                </label>
              ))}
            </fieldset>
            <p className={styles.reason}>
              A game is discarded when you leave this page, unless you save it.
            </p>
            <div className={styles.actions}>
              <button
                className={styles.primaryButton}
                type="button"
                disabled={!ready}
                onClick={() => void start(() => startGame(side, value))}
              >
                {starting ? 'Starting…' : 'Start game'}
              </button>
            </div>
          </>
        )}
      </section>
      {fromGame && typeof startGames === 'object' && (
        <>
          {chosen !== null && (
            <ChosenGame
              key={gameKey(chosen)}
              game={chosen}
              headingRef={chosenHeading}
              starting={starting}
              ready={ready}
              onStart={(ply) => void start(() => startFromGame(chosen, ply, value))}
              onClose={() => setChosen(null)}
              onSessionFailure={onSessionFailure}
            />
          )}
          <StartGameList
            title="Your last 10 analyzed games"
            empty="No analyzed games yet. Analyze your moves in a game under Games to see it here."
            games={startGames.recent}
            chosen={chosen}
            onChoose={setChosen}
            starring={starring}
            onFavorite={(game) => void toggleFavorite(game)}
          />
          <StartGameList
            title="Favorites"
            empty="No favorites yet. Star a game here or under Games to keep it here."
            games={startGames.favorites}
            chosen={chosen}
            onChoose={setChosen}
            starring={starring}
            onFavorite={(game) => void toggleFavorite(game)}
          />
        </>
      )}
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

/** A list of the owner's games to choose from, each with its favorite star. */
function StartGameList({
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
        <ul className={styles.positionList}>
          {games.map(({ game, favorite }) => (
            <li key={gameKey(game)}>
              <button
                className={styles.textButton}
                type="button"
                aria-pressed={chosen !== null && gameKey(chosen) === gameKey(game)}
                onClick={() => onChoose(game)}
              >
                {gameTitle(game)}
              </button>
              <span>{gameSummary(game)}</span>
              <FavoriteStar favorite={favorite} opponent={game.opponent.name} busy={starring !== null} onToggle={() => onFavorite(game)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * The chosen game on a board, at the position just before the owner's first mistake. The steps
 * and the arrow keys move to any position of the game, and the game starts from the one shown.
 */
function ChosenGame({
  game,
  headingRef,
  starting,
  ready,
  onStart,
  onClose,
  onSessionFailure,
}: {
  game: CatalogGame
  headingRef: RefObject<HTMLHeadingElement | null>
  starting: boolean
  ready: boolean
  onStart: (ply: number) => void
  onClose: () => void
  onSessionFailure: SessionFailure
}) {
  const [review, setReview] = useState<GameReview | 'loading' | 'failed'>('loading')
  const [index, setIndex] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    requestReview(game, null, controller.signal)
      .then((loaded) => {
        setReview(loaded)
        const first = firstMistake(loaded)
        // A game can start after at most MAX_START_PLY plies, so a later mistake opens there.
        setIndex(first === null ? 0 : Math.min(first.ply - 1, MAX_START_PLY))
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof ReviewRequestError &&
            (error.failure === 'not_connected' || error.failure === 'session_unavailable')) {
          onSessionFailure(error.failure)
          return
        }
        setReview('failed')
      })
    return () => controller.abort()
  }, [game, onSessionFailure])

  const title = `${gameTitle(game)}: you play ${game.ownerColor === 'white' ? 'White' : 'Black'}`
  if (typeof review !== 'object') {
    return (
      <section className={styles.panel} aria-labelledby="chosen-game-title">
        <h3 id="chosen-game-title" ref={headingRef} tabIndex={-1}>{title}</h3>
        {review === 'loading'
          ? <p role="status">Loading the game…</p>
          : <p role="alert">The game could not be loaded. Choose it again, or another game.</p>}
        <button className={styles.textButton} type="button" onClick={onClose}>Close</button>
      </section>
    )
  }

  const plies = review.plies
  const mistake = firstMistake(review)
  const fen = index === 0 ? review.initialFen : plies[index - 1].fen
  const navigation = {
    atStart: index === 0,
    atEnd: index >= plies.length,
    onStep: (step: StepTo) => setIndex(step === 'start' ? 0 : step === 'back' ? Math.max(0, index - 1)
      : step === 'forward' ? Math.min(plies.length, index + 1) : plies.length),
  }
  const moveText = (ply: number) => `${plyNumber(ply - 1, review.initialFen)}${plies[ply - 1].san}`
  const position = index === 0 ? 'The starting position' : `After ${moveText(index)}`
  const atMistake = mistake !== null && index === mistake.ply - 1
  const tooLate = index > MAX_START_PLY
  return (
    <section className={styles.panel} aria-labelledby="chosen-game-title">
      <h3 id="chosen-game-title" ref={headingRef} tabIndex={-1}>{title}</h3>
      <div className={styles.workspace}>
        <div className={styles.board}>
          <div
            className={styles.boardFocus}
            role="group"
            tabIndex={0}
            aria-label="Board navigation. Use the arrow keys, Home, and End to move through the game."
            onKeyDown={(event) => {
              const step = boardStepForKey(event.key)
              if (step === null || event.altKey || event.ctrlKey || event.metaKey) return
              event.preventDefault()
              navigation.onStep(step)
            }}
          >
            <ChessBoard
              fen={fen}
              orientation={game.ownerColor}
              label={`${position}.`}
              highlight={index === 0 ? null : plies[index - 1].uci}
              arrow={null}
            />
          </div>
          <BoardSteps navigation={navigation} label="Move through the game" />
        </div>
        <div className={styles.side}>
          <p className={styles.result} aria-live="polite">
            {position}.
            {atMistake && mistake !== null && ` Just before your first mistake, ${moveText(mistake.ply)} (${mistake.label}).`}
          </p>
          <p className={styles.reason}>
            {mistake === null
              ? 'Stockfish found no mistake of yours in this game, so it opens at the start.'
              : 'It opens just before your first mistake. Step back to try the opening again, or forward to any move.'}
            {' '}The game starts from the position shown, with you playing your own colour.
          </p>
          {tooLate && <p className={styles.error}>A game can start only within its first {MAX_START_PLY / 2} moves for each side ({MAX_START_PLY} half-moves). Step back to start.</p>}
          <p className={styles.reason}>A game is discarded when you leave this page, unless you save it.</p>
          <div className={styles.actions}>
            <button
              className={styles.primaryButton}
              type="button"
              disabled={!ready || tooLate}
              onClick={() => onStart(index)}
            >
              {starting ? 'Starting…' : 'Start from this position'}
            </button>
            <button className={styles.textButton} type="button" onClick={onClose}>Choose another game</button>
          </div>
        </div>
      </div>
    </section>
  )
}

/**
 * The owner's first error in the game's own-moves analysis: an inaccuracy, mistake, or blunder, or
 * a missed or allowed mate, as Guided Game's review counts errors. Null when there is none.
 */
function firstMistake(review: GameReview) {
  if (review.selected === null || review.selected.side !== 'my_moves') return null
  return review.selected.moves
    .filter((move) => move.label !== 'none' || move.mateEvent !== 'none')
    .reduce<{ ply: number; label: string } | null>((first, move) => first === null || move.ply < first.ply
      ? { ply: move.ply, label: move.label !== 'none' ? move.label : move.mateEvent === 'missed_mate' ? 'missed mate' : 'allowed mate' }
      : first, null)
}

/** The most moves a game can start after, as the server checks it. */
const MAX_START_PLY = 200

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

  const handlers: GameHandlers = { onGame, onStale: () => void refresh(), onSessionFailure }

  return (
    <div className={styles.page}>
      <a className={styles.backLink} href="#/training/thinking">Back to Training dashboard</a>
      <header className={styles.positionHeader}>
        <p className={styles.eyebrow}>Guided Game</p>
        <h2>{game.title ?? `You play ${sideName(game.ownerSide)} against Stockfish ${game.rating}`}</h2>
      </header>
      {message !== null && <p className={styles.notice} role="status">{message}</p>}
      {game.phase === 'owner_to_move' && (
        <OwnerTurn key={`${game.id}-${game.ply}-${game.retriedHere.length}`} game={game} routine={routine} handlers={handlers} />
      )}
      {game.phase === 'review' && game.pending !== null && (
        <ReviewTurn
          key={`${game.id}-${game.ply}-${game.pending.attemptNumber}`}
          game={game}
          pending={game.pending}
          routine={routine}
          handlers={handlers}
        />
      )}
      {game.phase === 'engine_to_move' && <EngineTurn key={`${game.id}-${game.ply}`} game={game} handlers={handlers} />}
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
  const lastOwn = [...game.moves].reverse().find((move) => move.byOwner)
  const lastKept = lastOwn?.attempts.find((attempt) => attempt.state === 'kept')
  const fromYourGame = game.lastMoveSan !== null && game.ply === game.openingPlies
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
        <dt>{game.lastMoveSan === null ? 'Position' : fromYourGame ? `${opponent} played in your game` : `${opponent} just played`}</dt>
        <dd className={styles.move}>
          {game.lastMoveSan === null || game.previousFen === null ? 'Starting position' : moveText(game.previousFen, game.lastMoveSan)}
        </dd>
      </div>
      {lastOwn !== undefined && lastKept?.review != null && (
        <div>
          <dt>Your last move</dt>
          <dd><span className={styles.move}>{lastOwn.san}</span>: {labelWord(lastKept.review)}</dd>
        </div>
      )}
    </dl>
  )
}

function OwnerTurn({ game, routine, handlers }: { game: Game; routine: RoutineStep[]; handlers: GameHandlers }) {
  const retried = game.retriedHere
  const [checked, setChecked] = useState<Partial<Record<Step, boolean>>>({})
  const [committing, setCommitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A failed move is taken back off the board by drawing the board afresh.
  const [boardKey, setBoardKey] = useState(0)

  const play = async (move: string) => {
    if (committing) return
    setCommitting(true)
    setError(null)
    const answers = Object.fromEntries(routine.map((step) => [
      step.key, checked[step.key] === true ? CHECKED : NOT_CHECKED,
    ])) as Record<Step, Answer>
    try {
      handlers.onGame(await commitMove(game, 'cues', answers, move))
    } catch (failure) {
      setCommitting(false)
      setBoardKey((key) => key + 1)
      handleFailure(failure, handlers, setError, 'Your move could not be saved.')
    }
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.board} data-active-board>
        <InteractiveChessBoard
          key={boardKey}
          fen={game.fen}
          orientation={game.ownerSide}
          label={`Guided Game: you play ${game.ownerSide}. Your move is played when you make it.`}
          disabled={committing}
          solution={null}
          initialLastMove={game.lastMove}
          onMove={(move) => {
            void play(move)
            return true
          }}
        />
      </div>
      <div className={styles.side}>
        <p className={styles.visuallyHidden} aria-live="polite">
          {committing ? 'Stockfish is checking your move.' : game.lastMoveSan === null ? 'Your move.' : `${game.lastMoveSan} was played. Your move.`}
        </p>
        <section className={styles.panel} aria-labelledby="game-turn-title">
          <h3 id="game-turn-title">Your move</h3>
          <GameFacts game={game} />
          {retried.length > 0 && (
            <p className={styles.notice}>
              You are trying this move again. Before, you played{' '}
              <span className={styles.move}>{retried.map((attempt) => attempt.moveSan).join(', ')}</span>.
              Stockfish&rsquo;s review of {retried.length === 1 ? 'it' : 'them'} appears again after your next move here.
            </p>
          )}
          <fieldset className={styles.moveChoice}>
            <legend>Before you move</legend>
            {routine.map((step) => (
              <label key={step.key} className={styles.check}>
                <input
                  type="checkbox"
                  checked={checked[step.key] === true}
                  disabled={committing}
                  onChange={(event) => setChecked((current) => ({ ...current, [step.key]: event.target.checked }))}
                />
                <span>
                  <strong>{step.title}:</strong>{' '}
                  {step.key === 'read' && game.lastMoveSan === null && game.ply === 0 ? FIRST_MOVE_READ_CUE : step.cue}
                </span>
              </label>
            ))}
          </fieldset>
          <p className={styles.reason}>
            {committing
              ? 'Stockfish is checking your move…'
              : 'Tick what you checked; nothing is required. Play your move on the board when you are ready.'}
          </p>
          {error !== null && <p className={styles.error} role="alert">{error}</p>}
        </section>
      </div>
    </div>
  )
}

function ReviewTurn({
  game,
  pending,
  routine,
  handlers,
}: {
  game: Game
  pending: Attempt
  routine: RoutineStep[]
  handlers: GameHandlers
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shownLine, setShownLine] = useState<'yours' | 'preferred'>('yours')
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headingRef.current?.focus(), [])

  const act = async (action: (game: Game) => Promise<Game>) => {
    setBusy(true)
    setError(null)
    try {
      handlers.onGame(await action(game))
    } catch (failure) {
      setBusy(false)
      handleFailure(failure, handlers, setError, 'That could not be saved.')
    }
  }

  const review = pending.review
  const afterFen = boardPositionAfter(game.fen, [pending.move])
  const line = review === null ? [pending.move]
    : shownLine === 'preferred' ? review.bestLine : [pending.move, ...review.answerLine]
  return (
    <div className={styles.workspace}>
      <div className={styles.board} data-active-board>
        <InteractiveChessBoard
          fen={game.fen}
          orientation={game.ownerSide}
          label={shownLine === 'preferred'
            ? "Stockfish's preferred line on the board, showing its better move first; step forward through the rest. Play moves to explore; nothing is saved."
            : "Your move on the board, showing Stockfish's reply first; step forward through the rest of its line. Play moves to explore; nothing is saved."}
          disabled={busy}
          solution={null}
          initialLastMove={game.lastMove}
          line={line}
          // Open on the moment that matters, not the end of an 8-move line: Stockfish's reply to
          // the owner's move, or its better move.
          shownMoves={shownLine === 'preferred' ? 1 : 2}
          onMove={() => true}
        />
      </div>
      <div className={styles.side}>
        <section className={styles.panel} data-state="feedback" aria-labelledby="game-review-title">
          <h3 id="game-review-title" ref={headingRef} tabIndex={-1}>Stockfish&rsquo;s review</h3>
          {review !== null && (
            <>
              <ReviewDetails game={game} move={pending.moveSan} review={review} />
              <fieldset className={styles.lineChoice}>
                <legend>On the board</legend>
                <label className={styles.check}>
                  <input type="radio" name="review-line" checked={shownLine === 'yours'} onChange={() => setShownLine('yours')} />
                  Your move and Stockfish&rsquo;s reply
                </label>
                <label className={styles.check}>
                  <input type="radio" name="review-line" checked={shownLine === 'preferred'} onChange={() => setShownLine('preferred')} />
                  Stockfish&rsquo;s better move and its line
                </label>
              </fieldset>
            </>
          )}
          <p className={styles.yourAnswer}>{checklistText(routine, pending)}</p>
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
            <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => void act(retryMove)}>
              Retry from before it
            </button>
            <button className={styles.primaryButton} type="button" disabled={busy} onClick={() => void act(keepMove)}>
              Keep my move
            </button>
          </div>
          <p className={styles.reason}>
            A retried move stays in the game&rsquo;s record, so the game shows that it was retried.
          </p>
        </section>
        {game.finding !== null && <CoachPanel card={coachCardAfter(game.finding, afterFen, true)} />}
      </div>
    </div>
  )
}

function ReviewDetails({ game, move, review }: { game: Game; move: string; review: Review }) {
  const better = review.bestLineSan[0]
  return (
    <>
      <p className={styles.result} data-review={review.label === 'none' ? 'clean' : 'error'}>
        {reviewSentence(move, review)}
      </p>
      <dl className={styles.referenceMoves}>
        <div>
          <dt>{better === move ? 'Stockfish’s line' : 'Better was'}</dt>
          <dd className={styles.move}>{better === move ? lineText(game.fen, review.bestLineSan) : moveText(game.fen, better)}</dd>
        </div>
        {better !== move && review.bestLineSan.length > 1 && (
          <div>
            <dt>Its line</dt>
            <dd className={styles.move}>{lineText(game.fen, review.bestLineSan)}</dd>
          </div>
        )}
        {review.answerLineSan.length > 0 && (
          <div>
            <dt>Stockfish&rsquo;s answer to {move}</dt>
            <dd className={styles.move}>{lineTextAt(turnAfterMove(game.fen), review.answerLineSan)}</dd>
          </div>
        )}
      </dl>
    </>
  )
}

/** Which checklist items were ticked before the move, in words. */
function checklistText(routine: RoutineStep[], attempt: Attempt) {
  const ticked = routine.filter((step) => {
    const answer = attempt.answers[step.key]
    return answer !== undefined && !answer.notSure && answer.text !== ''
  }).map((step) => step.title)
  if (ticked.length === 0) return 'Before this move, you ticked nothing on the checklist.'
  if (ticked.length === routine.length) return 'Before this move, you ticked the whole checklist.'
  return `Before this move, you ticked ${ticked.join(', ')}.`
}

function EngineTurn({ game, handlers }: { game: Game; handlers: GameHandlers }) {
  const [error, setError] = useState<string | null>(null)
  const [thinking, setThinking] = useState(false)
  const asked = useRef(false)

  const ask = async () => {
    setThinking(true)
    setError(null)
    try {
      handlers.onGame(await requestReply(game))
    } catch (failure) {
      setThinking(false)
      handleFailure(failure, handlers, setError, 'Stockfish could not move.')
    }
  }

  // Stockfish is asked once when its turn comes; the server refuses a repeated request.
  const askOnce = useRef(ask)
  askOnce.current = ask
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    void askOnce.current()
  }, [])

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
    <section className={styles.panel} aria-labelledby="game-record-title">
      <h3 id="game-record-title">The game</h3>
      {game.moves.length === 0 ? <p>No moves yet.</p> : (
        <ol className={styles.gameMoves}>
          {game.moves.map((move) => (
            <li key={move.ply}>
              <span className={styles.move}>{plyNumber(move.ply, game.startFen)}{move.san}</span>
              {move.byOwner && <span>{ownerMoveNote(move.attempts)}</span>}
              {move.ply < game.openingPlies && <span>from your game</span>}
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
        <div className={styles.saveFields}>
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
          <small>Unless you save it, the game is discarded when you leave this page.</small>
          {saveError !== null && <p className={styles.error} role="alert">{saveError}</p>}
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
