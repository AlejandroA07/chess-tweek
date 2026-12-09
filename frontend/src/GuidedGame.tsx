import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { boardPositionAfter } from './boardPosition'
import { boardStepForKey, InteractiveChessBoard, type StepTo } from './ChessBoard'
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
  loadGame,
  loadStartGames,
  loadSavedGames,
  MAX_REPLY_RANK,
  requestReply,
  saveGame,
  startFromGame,
  startGame,
  stopGame,
  takeBack,
  TITLE_MAX_LENGTH,
  type GameMove,
  type GuidedGame as Game,
  type Opponent,
  type StartGame,
  type StartGames,
  type Review,
  type SavedGames,
  type Side,
} from './guidedGameApi'
import {
  COMMON_REPLY_RANGE,
  failureText,
  labelWord,
  gameSummary,
  gameTitle,
  opponentName,
  opponentSentence,
  ordinal,
  ownerMoveNote,
  plyNumber,
  replyNote,
  resultSentence,
  reviewSentence,
  savedSummary,
  sideName,
} from './guidedGameText'
import { fetchLichess, games as gameCount, percent, START_FEN, type ExplorerMove } from './openingExplorer'
import { GUIDED_GAME, savedGameHref } from './guidedGameRoute'
import { requestReview, ReviewRequestError, type GameReview } from './reviewData'
import styles from './ThinkingPractice.module.css'
import type { JudgedMove } from './reviewData'
import { STEPS, type Answer, type RoutineStep, type Step } from './thinkingPracticeApi'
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
  // A message for the game screen when it opens, such as a first move that could not be saved.
  const [notice, setNotice] = useState<string | null>(null)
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
    return (
      <GameSetup
        onStarted={(started, message) => {
          setNotice(message ?? null)
          setGame(started)
        }}
        onSessionFailure={onSessionFailure}
      />
    )
  }
  return (
    <PlayView
      game={game}
      notice={notice}
      routine={routine}
      onGame={setGame}
      onNewGame={() => setGame(null)}
      onSessionFailure={onSessionFailure}
    />
  )
}

/** The way back to the Training Dashboard; the page title names the mode, with no introduction. */
function GameHero() {
  return <a className={styles.backLink} href="#/training/thinking">Back to Training dashboard</a>
}

/**
 * The start of Guided Game: a board ready to play, with the choices on the right (owner request,
 * 2026-12-09). The first move made on the board starts the game with the choices shown, and is
 * judged like every other. The board shows the standard starting position, or one of the owner's
 * games just before their first mistake, stepped to any move.
 */
function GameSetup({
  onStarted,
  onSessionFailure,
}: {
  onStarted: (game: Game, notice?: string) => void
  onSessionFailure: SessionFailure
}) {
  const [saved, setSaved] = useState<SavedGames | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [startGames, setStartGames] = useState<StartGames | 'loading' | 'failed'>('loading')
  // Where the game starts: the standard position, ready to play, or one of the owner's games.
  const [from, setFrom] = useState<'game' | 'standard'>('standard')
  const [chosen, setChosen] = useState<CatalogGame | null>(null)
  const [side, setSide] = useState<Side>('white')
  // The owner picks the rating for each game; it starts at the server's default every time.
  const [rating, setRating] = useState('')
  // The opponent: the most played Lichess replies by default (owner decision, 2026-12-09), or Stockfish.
  const [opponentKind, setOpponentKind] = useState<Opponent['kind']>('common_replies')
  const [replyMode, setReplyMode] = useState<'rank' | 'range'>('rank')
  const [rank, setRank] = useState(1)
  const [rangeFrom, setRangeFrom] = useState(1)
  const [rangeTo, setRangeTo] = useState(2)
  const [starting, setStarting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null)
  // The game whose star is being changed; its star waits until the change is saved.
  const [starring, setStarring] = useState<string | null>(null)
  // A move that could not start a game is taken off the board by drawing it afresh.
  const [boardKey, setBoardKey] = useState(0)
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
        if (active) setStartGames(loaded)
      })
      .catch((error: unknown) => {
        if (!active || reportSessionFailure(error, onSessionFailure)) return
        setStartGames('failed')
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
  const chosenGame = useChosenGame(fromGame ? chosen : null, onSessionFailure)
  const limits = saved?.ratings ?? null
  const value = Number(rating)
  const ratingError = limits === null
    ? null
    : rating.trim() === '' || !Number.isInteger(value)
      ? 'Enter a whole number.'
      : value < limits.lowest || value > limits.highest
        ? `Choose a rating from ${limits.lowest} to ${limits.highest}.`
        : null
  const rangeError = opponentKind === 'common_replies' && replyMode === 'range' && rangeFrom > rangeTo
    ? 'The first rank cannot come after the last.'
    : null
  const opponent: Opponent = opponentKind === 'stockfish'
    ? { kind: 'stockfish' }
    : replyMode === 'rank'
      ? { kind: 'common_replies', from: rank, to: rank }
      : { kind: 'common_replies', from: rangeFrom, to: rangeTo }

  // The position on the board: the standard start, or the chosen game at the move stepped to.
  const review = fromGame && typeof chosenGame.review === 'object' ? chosenGame.review : null
  const index = chosenGame.index
  const plies = review?.plies ?? []
  const tooLate = review !== null && index > MAX_START_PLY
  const fen = review === null ? START_FEN : index === 0 ? review.initialFen : plies[index - 1].fen
  const orientation: Side = review === null || chosen === null ? side : chosen.ownerColor
  const ownerToMove = (fen.split(' ')[1] === 'w') === (orientation === 'white')
  const positionReady = !fromGame || review !== null
  const ready = limits !== null && ratingError === null && rangeError === null && !starting && positionReady && !tooLate
  const canPlay = ready && ownerToMove

  /** Opens one of the owner's games on the board, just before their first mistake. */
  const choose = (game: CatalogGame) => {
    setFrom('game')
    setChosen(game)
    setMessage(null)
  }

  const begin = () => review !== null && chosen !== null
    ? startFromGame(chosen, index, value, opponent)
    : startGame(side, value, opponent)

  const startFailure = (error: unknown) => {
    setStarting(false)
    setBoardKey((key) => key + 1)
    if (reportSessionFailure(error, onSessionFailure)) return
    setMessage(error instanceof GameRequestError && error.code === 'game_not_found'
      ? 'A game cannot start there: the game may have ended at that move, or it is no longer stored. Choose another position.'
      : 'The game could not be started. Nothing has changed; try again.')
  }

  const start = async () => {
    if (!ready) return
    setStarting(true)
    setMessage(null)
    try {
      onStarted(await begin())
    } catch (error) {
      startFailure(error)
    }
  }

  /** Starts the game with the owner's first move, played on the board; it is judged like any other. */
  const playFirst = async (move: string) => {
    if (!canPlay) return
    setStarting(true)
    setMessage(null)
    let started: Game
    try {
      started = await begin()
    } catch (error) {
      startFailure(error)
      return
    }
    try {
      onStarted(await commitMove(started, 'cues', FIRST_MOVE_ANSWERS, move))
    } catch (failure) {
      if (reportSessionFailure(failure, onSessionFailure)) return
      onStarted(started, `The game started, but your first move could not be saved. ${failureText(failure, '')} Play it again on the board.`)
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

  const navigation = review === null ? null : {
    atStart: index === 0,
    atEnd: index >= plies.length,
    onStep: (step: StepTo) => chosenGame.setIndex(step === 'start' ? 0 : step === 'back' ? Math.max(0, index - 1)
      : step === 'forward' ? Math.min(plies.length, index + 1) : plies.length),
  }
  const moveName = (ply: number) => review === null ? '' : `${plyNumber(ply - 1, review.initialFen)}${plies[ply - 1].san}`
  const mistake = review === null ? null : firstMistake(review)
  const position = review === null
    ? 'The starting position'
    : index === 0 ? 'The starting position' : `After ${moveName(index)}`
  const boardHint = starting
    ? 'Starting the game…'
    : fromGame && chosen === null
      ? 'Choose one of your games under the board. It opens just before your first mistake.'
      : fromGame && review === null
        ? 'Loading the game…'
        : tooLate
          ? `A game can start only within its first ${MAX_START_PLY / 2} moves for each side (${MAX_START_PLY} half-moves). Step back to start.`
          : ownerToMove
            ? 'Play your first move on the board to start the game.'
            : 'Your opponent moves first here. Press Start to begin.'

  const ratingField = (
    <div className={styles.rangeFields}>
      <label className={styles.field}>
        <span>{opponentKind === 'stockfish' ? 'Stockfish rating' : 'Stockfish rating where no games are left'}</span>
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
          : `From ${limits.lowest} to ${limits.highest}; ${limits.standard} by default. Stockfish deliberately plays weaker moves to match it${opponentKind === 'common_replies' ? ' when no players at this level reached the position' : ''}. Your own moves are still judged at full strength.`}
      </small>
      {ratingError !== null && <p className={styles.error} role="alert">{ratingError}</p>}
    </div>
  )

  return (
    <div className={styles.page}>
      <GameHero />
      <div className={styles.workspace}>
        <div className={styles.board} data-active-board>
          <div
            className={styles.boardFocus}
            role="group"
            aria-label={review === null ? 'The board' : 'Board navigation. Use the arrow keys, Home, and End to move through the game.'}
            onKeyDown={(event) => {
              const step = boardStepForKey(event.key)
              if (navigation === null || step === null || event.altKey || event.ctrlKey || event.metaKey) return
              event.preventDefault()
              navigation.onStep(step)
            }}
          >
            <InteractiveChessBoard
              key={boardKey}
              fen={fen}
              orientation={orientation}
              label={`${position}. ${boardHint}`}
              disabled={!canPlay}
              solution={null}
              initialLastMove={review === null || index === 0 ? null : plies[index - 1].uci}
              navigation={navigation}
              onMove={(move) => {
                void playFirst(move)
                return true
              }}
            />
          </div>
          <p className={styles.reason} aria-live="polite">{boardHint}</p>
          {/* The owner's games to start from, always under the board; choosing one opens it there. */}
          {hasGames && typeof startGames === 'object' && (
            <div className={styles.boardLists}>
              <StartGameList
                title="Your last 10 analyzed games"
                empty="No analyzed games yet. Analyze your moves in a game under Games to see it here."
                games={startGames.recent}
                chosen={fromGame ? chosen : null}
                onChoose={choose}
                starring={starring}
                onFavorite={(game) => void toggleFavorite(game)}
              />
              <StartGameList
                title="Favorites"
                empty="No favorites yet. Star a game here or under Games to keep it here."
                games={startGames.favorites}
                chosen={fromGame ? chosen : null}
                onChoose={choose}
                starring={starring}
                onFavorite={(game) => void toggleFavorite(game)}
              />
            </div>
          )}
        </div>
        <div className={styles.side}>
          <section className={styles.panel} aria-labelledby="game-setup-title">
            <h3 id="game-setup-title">New game</h3>
            <fieldset className={styles.lineChoice}>
              <legend>Start from</legend>
              <label className={styles.check}>
                <input type="radio" name="guided-game-start" checked={!fromGame} onChange={() => setFrom('standard')} />
                The standard starting position
              </label>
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
            </fieldset>
            {startGames === 'loading' && <p className={styles.reason}>Loading your games…</p>}
            {startGames === 'failed' && <p className={styles.reason} role="status">Your games could not be loaded; you can still start from the standard position.</p>}
            {typeof startGames === 'object' && !hasGames && (
              <p className={styles.reason}>
                No games to start from yet. Analyze your games under Games, or star one there as a favorite.
              </p>
            )}
            {fromGame && chosen !== null && (
              <div className={styles.given} aria-live="polite">
                <h4 id="chosen-game-title" ref={chosenHeading} tabIndex={-1}>
                  {gameTitle(chosen)}: you play {chosen.ownerColor === 'white' ? 'White' : 'Black'}
                </h4>
                {chosenGame.review === 'loading' && <p role="status">Loading the game…</p>}
                {chosenGame.review === 'failed' && <p role="alert">The game could not be loaded. Choose it again, or another game.</p>}
                {review !== null && (
                  <>
                    <p className={styles.result}>
                      {position}.
                      {mistake !== null && index === mistake.ply - 1 && ` Just before your first mistake, ${moveName(mistake.ply)} (${mistake.label}).`}
                    </p>
                    <p className={styles.reason}>
                      {mistake === null
                        ? 'Stockfish found no mistake of yours in this game, so it opens at the start.'
                        : 'It opens just before your first mistake. Step back to try the opening again, or forward to any move.'}
                      {' '}The game starts from the position shown, with you playing your own colour.
                    </p>
                  </>
                )}
                <button className={styles.textButton} type="button" onClick={() => setChosen(null)}>Choose another game</button>
              </div>
            )}
            <OpponentChoice
              kind={opponentKind}
              replyMode={replyMode}
              rank={rank}
              rangeFrom={rangeFrom}
              rangeTo={rangeTo}
              error={rangeError}
              onKind={setOpponentKind}
              onReplyMode={setReplyMode}
              onRank={setRank}
              onRangeFrom={setRangeFrom}
              onRangeTo={setRangeTo}
            />
            {ratingField}
            {!fromGame && (
              <fieldset className={styles.rangeFields}>
                <legend>You play</legend>
                {(['white', 'black'] as const).map((option) => (
                  <label key={option} className={styles.check}>
                    <input type="radio" name="guided-game-side" checked={side === option} onChange={() => setSide(option)} />
                    {sideName(option)}
                  </label>
                ))}
              </fieldset>
            )}
            {message !== null && <p className={styles.error} role="alert">{message}</p>}
            <p className={styles.reason}>A game is discarded when you leave this page, unless you save it.</p>
            <div className={styles.actions}>
              <button className={styles.primaryButton} type="button" disabled={!ready} onClick={() => void start()}>
                {starting ? 'Starting…' : fromGame ? 'Start from this position' : 'Start game'}
              </button>
            </div>
          </section>
        </div>
      </div>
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
                <a href={savedGameHref(entry.id)}>{entry.title ?? `Game as ${sideName(entry.ownerSide)} against ${opponentName(entry.opponent, entry.rating)}`}</a>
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

/** The routine answers of a first move played straight from the start board: nothing ticked. */
const FIRST_MOVE_ANSWERS = Object.fromEntries(STEPS.map((step) => [step, NOT_CHECKED])) as Record<Step, Answer>

/**
 * One of the owner's games, read with the Game Review data, and the move it is stepped to: just
 * before the owner's first mistake when it opens.
 */
function useChosenGame(game: CatalogGame | null, onSessionFailure: SessionFailure) {
  const [review, setReview] = useState<GameReview | 'loading' | 'failed' | null>(null)
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (game === null) {
      setReview(null)
      return
    }
    setReview('loading')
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

  return { review, index, setIndex }
}

const RANKS = Array.from({ length: MAX_REPLY_RANK }, (_, index) => index + 1)

/**
 * Who plays the other side: the replies Lichess Rapid players rated 1400–1999 play most, at one
 * rank or at random within a range of ranks, or Stockfish.
 */
function OpponentChoice({
  kind,
  replyMode,
  rank,
  rangeFrom,
  rangeTo,
  error,
  onKind,
  onReplyMode,
  onRank,
  onRangeFrom,
  onRangeTo,
}: {
  kind: Opponent['kind']
  replyMode: 'rank' | 'range'
  rank: number
  rangeFrom: number
  rangeTo: number
  error: string | null
  onKind: (kind: Opponent['kind']) => void
  onReplyMode: (mode: 'rank' | 'range') => void
  onRank: (rank: number) => void
  onRangeFrom: (rank: number) => void
  onRangeTo: (rank: number) => void
}) {
  const rankSelect = (label: string, value: number, onChange: (rank: number) => void, disabled: boolean) => (
    <label className={styles.field}>
      <span>{label}</span>
      <select value={value} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))}>
        {RANKS.map((option) => (
          <option key={option} value={option}>{option === 1 ? '1st (most played)' : ordinal(option)}</option>
        ))}
      </select>
    </label>
  )
  return (
    <>
      <fieldset className={styles.lineChoice}>
        <legend>Your opponent</legend>
        <label className={styles.check}>
          <input type="radio" name="guided-game-opponent" checked={kind === 'common_replies'} onChange={() => onKind('common_replies')} />
          The most played replies at {COMMON_REPLY_RANGE} (Lichess Rapid)
        </label>
        <label className={styles.check}>
          <input type="radio" name="guided-game-opponent" checked={kind === 'stockfish'} onChange={() => onKind('stockfish')} />
          Stockfish
        </label>
      </fieldset>
      {kind === 'common_replies' && (
        <fieldset className={styles.rangeFields}>
          <legend>Which reply</legend>
          <div className={styles.replyOption}>
            <label className={styles.check}>
              <input type="radio" name="guided-game-reply" checked={replyMode === 'rank'} onChange={() => onReplyMode('rank')} />
              Always the same rank
            </label>
            {rankSelect('Rank', rank, onRank, replyMode !== 'rank')}
          </div>
          <div className={styles.replyOption}>
            <label className={styles.check}>
              <input type="radio" name="guided-game-reply" checked={replyMode === 'range'} onChange={() => onReplyMode('range')} />
              At random between
            </label>
            {rankSelect('From', rangeFrom, onRangeFrom, replyMode !== 'range')}
            {rankSelect('To', rangeTo, onRangeTo, replyMode !== 'range')}
          </div>
          <small>
            Rank 1 is the move played most often in that position. Where fewer replies were played, the
            least played of them is used; where none were, Stockfish plays at the rating below.
          </small>
          {error !== null && <p className={styles.error} role="alert">{error}</p>}
        </fieldset>
      )}
    </>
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
  notice,
  routine,
  onGame,
  onNewGame,
  onSessionFailure,
}: {
  game: Game
  /** Shown when the game screen opens, such as a first move that could not be saved. */
  notice: string | null
  routine: RoutineStep[]
  onGame: (game: Game) => void
  onNewGame: () => void
  onSessionFailure: SessionFailure
}) {
  const [message, setMessage] = useState<string | null>(notice)
  const [takingBack, setTakingBack] = useState(false)
  // The Game Review's finding comes only with the committed move it judges, so it is kept here
  // while that move is still the owner's last one.
  const [finding, setFinding] = useState<{ ply: number; finding: JudgedMove } | null>(() => {
    const own = lastOwnerMove(game)
    return game.finding !== null && own !== null ? { ply: own.ply, finding: game.finding } : null
  })

  const update = useCallback((next: Game) => {
    const own = lastOwnerMove(next)
    if (next.finding !== null && own !== null) setFinding({ ply: own.ply, finding: next.finding })
    onGame(next)
  }, [onGame])

  /** Reloads the game after a stale request, for example from another tab. */
  const refresh = useCallback(async () => {
    try {
      update(await loadGame(game.id))
      setMessage('The game had already moved on, perhaps in another tab. It is shown as it is now.')
    } catch (error) {
      if (reportSessionFailure(error, onSessionFailure)) return
      setMessage('The game could not be loaded. Try again.')
    }
  }, [game.id, update, onSessionFailure])

  const handlers: GameHandlers = { onGame: update, onStale: () => void refresh(), onSessionFailure }

  const takeBackTo = async (ply: number) => {
    if (takingBack) return
    setTakingBack(true)
    setMessage(null)
    try {
      update(await takeBack(game, ply))
    } catch (failure) {
      handleFailure(failure, handlers, setMessage, 'The move could not be taken back.')
    } finally {
      setTakingBack(false)
    }
  }

  const lastOwn = lastOwnerMove(game)
  const lastFinding = finding !== null && lastOwn !== null && finding.ply === lastOwn.ply &&
    finding.finding.uci === lastOwn.move ? finding.finding : null
  const review = lastOwn === null ? null : (
    <LastMoveReview
      game={game}
      move={lastOwn}
      finding={lastFinding}
      busy={takingBack}
      onTakeBack={(ply) => void takeBackTo(ply)}
    />
  )

  return (
    <div className={styles.page}>
      <a className={styles.backLink} href="#/training/thinking">Back to Training dashboard</a>
      <header className={styles.positionHeader}>
        <p className={styles.eyebrow}>Guided Game</p>
        <h2>{game.title ?? `You play ${sideName(game.ownerSide)} against ${opponentName(game.opponent, game.rating)}`}</h2>
      </header>
      {message !== null && <p className={styles.notice} role="status">{message}</p>}
      {game.phase === 'owner_to_move' && (
        <OwnerTurn
          key={`${game.id}-${game.ply}-${game.retriedHere.length}`}
          game={game}
          routine={routine}
          handlers={handlers}
          busy={takingBack}
          review={review}
        />
      )}
      {game.phase === 'engine_to_move' && (
        <EngineTurn key={`${game.id}-${game.ply}`} game={game} handlers={handlers} review={review} />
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
          <div className={styles.side}>
            <section className={styles.panel} data-state="feedback" aria-labelledby="game-over-title">
              <h3 id="game-over-title">Game over</h3>
              <p className={styles.result}>{resultSentence(game)}</p>
            </section>
            {review}
          </div>
        </div>
      )}
      <CommonMovesRow game={game} />
      <GameRecord
        game={game}
        busy={takingBack}
        onGame={update}
        onTakeBack={(ply) => void takeBackTo(ply)}
        onNewGame={onNewGame}
        onSessionFailure={onSessionFailure}
      />
    </div>
  )
}

/** The owner's last move of the game itself, not one played before it began; null before the first. */
function lastOwnerMove(game: Game): GameMove | null {
  return [...game.moves].reverse().find((move) => move.byOwner && move.ply >= game.openingPlies) ?? null
}

/** The position before the move at {@code ply}. */
function positionBefore(game: Game, ply: number) {
  return boardPositionAfter(game.startFen, game.moves.slice(0, ply).map((move) => move.move))
}

function GameFacts({ game }: { game: Game }) {
  const opponent = game.ownerSide === 'white' ? 'Black' : 'White'
  const fromYourGame = game.lastMoveSan !== null && game.ply === game.openingPlies
  return (
    <dl className={styles.facts}>
      <div>
        <dt>You play</dt>
        <dd>{sideName(game.ownerSide)}</dd>
      </div>
      <div>
        <dt>Your opponent</dt>
        <dd>{game.opponent.kind === 'stockfish' ? <span className={styles.move}>Stockfish {game.rating}</span> : opponentName(game.opponent, game.rating)}</dd>
      </div>
      {game.opponent.kind === 'common_replies' && (
        <div>
          <dt>Where no games are left</dt>
          <dd className={styles.move}>Stockfish {game.rating}</dd>
        </div>
      )}
      <div>
        <dt>{game.lastMoveSan === null ? 'Position' : fromYourGame ? `${opponent} played in your game` : `${opponent} just played`}</dt>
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
  handlers,
  busy,
  review,
}: {
  game: Game
  routine: RoutineStep[]
  handlers: GameHandlers
  /** A take-back is under way: the board waits. */
  busy: boolean
  /** Stockfish's review of the owner's last move, beside the board. */
  review: ReactNode
}) {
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
          disabled={committing || busy}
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
              You took back a move here. Before, you played{' '}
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
              : 'Tick what you checked; nothing is required. Play your move on the board when you are ready. Stockfish judges it at once.'}
          </p>
          {error !== null && <p className={styles.error} role="alert">{error}</p>}
        </section>
        {/* The last move's review is hidden while a retried move is reconsidered: it names the better move. */}
        {retried.length === 0 && review}
      </div>
    </div>
  )
}

/**
 * Stockfish's review of the owner's last move, shown as soon as it is played: the label, the
 * better move and its line, Stockfish's answer, and, right after the move, the coach card. The
 * move can be taken back to play again from the position before it.
 */
function LastMoveReview({
  game,
  move,
  finding,
  busy,
  onTakeBack,
}: {
  game: Game
  move: GameMove
  finding: JudgedMove | null
  busy: boolean
  onTakeBack: (ply: number) => void
}) {
  const kept = move.attempts.find((attempt) => attempt.state === 'kept')
  const before = positionBefore(game, move.ply)
  if (kept === undefined || kept.review === null || before === null) return null
  const after = boardPositionAfter(before, [move.move])
  const name = `${plyNumber(move.ply, game.startFen)}${move.san}`
  return (
    <>
      <section className={styles.panel} data-state="feedback" aria-labelledby="last-move-title">
        <h3 id="last-move-title">Your last move: <span className={styles.move}>{name}</span></h3>
        <div aria-live="polite">
          <ReviewDetails fen={before} move={move.san} review={kept.review} />
        </div>
        <div className={styles.actions}>
          <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => onTakeBack(move.ply)}>
            Take back {move.san}
          </button>
        </div>
        <p className={styles.reason}>
          You play again from the position before it. A taken-back move stays in the game&rsquo;s record as retried.
        </p>
      </section>
      {finding !== null && after !== null && <CoachPanel card={coachCardAfter(finding, after, true)} />}
    </>
  )
}

function ReviewDetails({ fen, move, review }: { fen: string; move: string; review: Review }) {
  const better = review.bestLineSan[0]
  return (
    <>
      <p className={styles.result} data-review={review.label === 'none' && review.mateEvent === 'none' ? 'clean' : 'error'}>
        {reviewSentence(move, review)}
      </p>
      <dl className={styles.referenceMoves}>
        <div>
          <dt>{better === move ? 'Stockfish’s line' : 'Better was'}</dt>
          <dd className={styles.move}>{better === move ? lineText(fen, review.bestLineSan) : moveText(fen, better)}</dd>
        </div>
        {better !== move && review.bestLineSan.length > 1 && (
          <div>
            <dt>Its line</dt>
            <dd className={styles.move}>{lineText(fen, review.bestLineSan)}</dd>
          </div>
        )}
        {review.answerLineSan.length > 0 && (
          <div>
            <dt>Stockfish&rsquo;s answer to {move}</dt>
            <dd className={styles.move}>{lineTextAt(turnAfterMove(fen), review.answerLineSan)}</dd>
          </div>
        )}
      </dl>
    </>
  )
}

function EngineTurn({ game, handlers, review }: { game: Game; handlers: GameHandlers; review: ReactNode }) {
  const [error, setError] = useState<string | null>(null)
  const [thinking, setThinking] = useState(false)
  const asked = useRef(false)
  const common = game.opponent.kind === 'common_replies'

  const ask = async () => {
    setThinking(true)
    setError(null)
    try {
      handlers.onGame(await requestReply(game))
    } catch (failure) {
      setThinking(false)
      handleFailure(failure, handlers, setError, common ? 'Your opponent could not move.' : 'Stockfish could not move.')
    }
  }

  // The opponent is asked once when its turn comes; the server refuses a repeated request.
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
          label="Your opponent is to move. The position stays on the board meanwhile."
          disabled
          solution={null}
          initialLastMove={game.lastMove}
          onMove={() => false}
        />
      </div>
      <div className={styles.side}>
        <section className={styles.panel} aria-live="polite" aria-labelledby="engine-turn-title">
          <h3 id="engine-turn-title">Your opponent&rsquo;s move</h3>
          {thinking && (
            <p>
              {common
                ? `Looking up the most played replies at ${COMMON_REPLY_RANGE}…`
                : `Stockfish (${game.rating}) is thinking…`}
            </p>
          )}
          {error !== null && (
            <>
              <p className={styles.error} role="alert">{error}</p>
              <button className={styles.primaryButton} type="button" onClick={() => void ask()}>
                Ask again
              </button>
            </>
          )}
        </section>
        {review}
      </div>
    </div>
  )
}

/**
 * What Lichess Rapid players rated 1400–1999 played in the positions before the owner's last move
 * and before the opponent's last reply. Only moves already played are shown: the list for the
 * position the owner is about to move in would give the answer away.
 */
function CommonMovesRow({ game }: { game: Game }) {
  const played = game.moves.filter((move) => move.ply >= game.openingPlies)
  const lastOwn = [...played].reverse().find((move) => move.byOwner)
  const lastReply = [...played].reverse().find((move) => !move.byOwner)
  const shown = [lastOwn, lastReply]
    .filter((move): move is GameMove => move !== undefined)
    .sort((first, second) => first.ply - second.ply)
  if (shown.length === 0) return null
  return (
    <section className={styles.panel} aria-labelledby="common-moves-title">
      <h3 id="common-moves-title">What players at {COMMON_REPLY_RANGE} played</h3>
      <p className={styles.reason}>Lichess Rapid games. The move played in this game is marked.</p>
      <div className={styles.commonMoves}>
        {shown.map((move) => {
          const before = positionBefore(game, move.ply)
          if (before === null) return null
          const name = `${plyNumber(move.ply, game.startFen)}${move.san}`
          return (
            <CommonMoves
              key={`${move.ply}-${before}`}
              fen={before}
              played={move.move}
              title={move.byOwner ? `Before your move ${name}` : `Before your opponent’s ${name}`}
            />
          )
        })}
      </div>
    </section>
  )
}

function CommonMoves({ fen, played, title }: { fen: string; played: string; title: string }) {
  const [state, setState] = useState<ExplorerMove[] | 'loading' | 'failed'>('loading')
  const id = useId()

  useEffect(() => {
    const controller = new AbortController()
    fetchLichess(fen, ['rapid'], [1400, 1600, 1800], controller.signal)
      .then((statistics) => setState(statistics.moves
        .filter((move) => gameCount(move.results) > 0)
        .sort((first, second) => gameCount(second.results) - gameCount(first.results))))
      .catch(() => {
        if (!controller.signal.aborted) setState('failed')
      })
    return () => controller.abort()
  }, [fen])

  const total = typeof state === 'object' ? state.reduce((sum, move) => sum + gameCount(move.results), 0) : 0
  return (
    <section aria-labelledby={id}>
      <h4 id={id}>{title}</h4>
      {state === 'loading' && <p className={styles.reason} role="status">Loading the most played moves…</p>}
      {state === 'failed' && <p className={styles.reason} role="status">The most played moves could not be loaded from Lichess.</p>}
      {typeof state === 'object' && state.length === 0 && (
        <p className={styles.reason}>No players at {COMMON_REPLY_RANGE} reached this position in Lichess Rapid games.</p>
      )}
      {typeof state === 'object' && state.length > 0 && (
        <table className={styles.commonMovesTable}>
          <caption className={styles.visuallyHidden}>{title}: the most played moves</caption>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Move</th>
              <th scope="col">Games</th>
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {state.map((move, index) => {
              const isPlayed = move.uci === played || normalCastling(move.uci) === played
              const count = gameCount(move.results)
              return (
                <tr key={move.uci} data-played={isPlayed || undefined}>
                  <td className={styles.move}>{index + 1}</td>
                  <th scope="row" className={styles.move}>
                    {move.san}{isPlayed && <span className={styles.playedMark}> played</span>}
                  </th>
                  <td className={styles.move}>{count.toLocaleString('en-US')}</td>
                  <td className={styles.move}>{percent(count, total)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}

/** Lichess writes castling as the king taking its own rook (e1h1); the game keeps e1g1. */
function normalCastling(uci: string) {
  const castling: Record<string, string> = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' }
  return castling[uci] ?? uci
}

function GameRecord({
  game,
  busy,
  onGame,
  onTakeBack,
  onNewGame,
  onSessionFailure,
}: {
  game: Game
  /** A take-back is under way. */
  busy: boolean
  onGame: (game: Game) => void
  /** Takes back the owner's move at a ply and every move after it. */
  onTakeBack: (ply: number) => void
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
