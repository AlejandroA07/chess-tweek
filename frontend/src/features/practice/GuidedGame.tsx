import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { boardStepForKey, InteractiveChessBoard, type StepTo } from '../../shared/chess/ChessBoard'
import { EvaluationBar, type BarEvaluation } from '../../shared/chess/EvaluationBar'
import { FavoriteStar } from '../games/FavoriteStar'
import { FavoriteRequestError, favoriteFailureText, setFavorite } from '../games/favoriteGames'
import type { CatalogGame } from '../games/gameCatalog'
import { skipToken, useQuery } from '@tanstack/react-query'
import { gameKey } from '../games/gameRef'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import {
  chooseReply,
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
  switchSide,
  takeBack,
  TITLE_MAX_LENGTH,
  type GameMove,
  type GuidedGame as Game,
  type Opponent,
  type StartGame,
  type StartGames,
  type SavedGames,
  type Side,
} from './guidedGameApi'
import {
  COMMON_REPLY_RANGE,
  failureText,
  gameSummary,
  gameTitle,
  ordinal,
  opponentName,
  ownerMoveNote,
  plyNumber,
  replyNote,
  resultSentence,
  savedSummary,
  sideName,
  verdictDetail,
  verdictHeading,
} from './guidedGameText'
import { fetchLichess, games as gameCount, percent, START_FEN, type ExplorerMove } from '../openings/openingExplorer'
import { GUIDED_GAME, savedGameHref } from './guidedGameRoute'
import { requestReview, ReviewRequestError, type GameReview } from '../games/reviewData'
import styles from './ThinkingPractice.module.css'
import { STEPS, type Answer, type Step } from './thinkingPracticeApi'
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

/**
 * The routine answers sent with every move. The page shows no checklist (owner request,
 * 2026-12-09), so each step is recorded as not ticked; the server's answer format is unchanged.
 */
const NO_CHECKLIST = Object.fromEntries(STEPS.map((step) => [step, { text: '', notSure: true }])) as Record<Step, Answer>

/** The most moves a game can start after, as the server checks it. */
const MAX_START_PLY = 200

const RANKS = Array.from({ length: MAX_REPLY_RANK }, (_, index) => index + 1)

/**
 * Unsaved games waiting to be discarded after their page was left. A development double render
 * leaves and returns at once, so the discard waits a moment and is cancelled by the return.
 */
const pendingDiscards = new Map<number, ReturnType<typeof setTimeout>>()

export function GuidedGame({
  connectionState,
  gameId,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  /** A saved game to reopen, or null for a new game. */
  gameId: number | null
  onSessionFailure: SessionFailure
}) {
  const connected = connectionState === 'connected'
  const [saved, setSaved] = useState<Game | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed' | 'missing'>(gameId === null ? 'ready' : 'loading')

  useEffect(() => {
    if (gameId === null || !connected) return
    let active = true
    loadGame(gameId)
      .then((loaded) => {
        if (!active) return
        setSaved(loaded)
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

  if (!connected) {
    return (
      <div className={styles.page}>
        <a className={styles.backLink} href="#/training/thinking">Back to Training dashboard</a>
        <p className={styles.notice} role="status">
          Sign in with Lichess to use Guided Game: your games are kept on this computer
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
  return <GuidedBoard key={saved?.id ?? 'new'} initialGame={saved} onSessionFailure={onSessionFailure} />
}

/** How the opponent's replies are chosen when the owner does not choose them (Auto). */
type ReplySettings = { mode: 'rank' | 'range'; rank: number; from: number; to: number }

type Turn = 'owner' | 'opponent' | 'over'

/**
 * Guided Game on one screen (owner request, 2026-12-09): a board ready to play from the starting
 * position, with Starting position and Flip board; beside it, a box as tall as the board with the
 * owner's turn, the verdict on their last move, the opponent's replies (Auto, by rank, or Manual,
 * chosen from the Lichess list), and the game record; the owner's games under it. A game begins
 * with the first move made, the owner's or, in Manual, the opponent's. Flipping the board hands
 * the owner the other side, before or during a game.
 */
function GuidedBoard({
  initialGame,
  onSessionFailure,
}: {
  initialGame: Game | null
  onSessionFailure: SessionFailure
}) {
  const [game, setGame] = useState<Game | null>(initialGame)
  // Before a game: the side the owner plays, and one of their games to start in.
  const [side, setSide] = useState<Side>('white')
  const [chosen, setChosen] = useState<CatalogGame | null>(null)
  const chosenGame = useChosenGame(game === null ? chosen : null, onSessionFailure)
  const savedQuery = useQuery({ queryKey: ['guided-game', 'saved'], queryFn: ({ signal }) => loadSavedGames(signal) })
  const savedLost = useReadFailure(savedQuery, reportSessionFailure, onSessionFailure, ignoreFailure)
  const savedView = queryView(savedQuery, savedLost === true)
  const savedGames: SavedGames | null = savedView.kind === 'ready' ? savedView.data : null
  const savedState: 'loading' | 'ready' | 'failed' = savedView.kind === 'error' ? 'failed' : savedView.kind
  const { refetch: refetchSaved } = savedQuery
  const loadSaved = useCallback(async () => {
    await refetchSaved()
  }, [refetchSaved])
  const [startGames, setStartGames] = useState<StartGames | 'loading' | 'failed'>('loading')
  const [starring, setStarring] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null)
  // The opponent's replies: the most played at 1400-1999 by rank (Auto), or chosen by the owner (Manual).
  const [manual, setManual] = useState(false)
  const [reply, setReply] = useState<ReplySettings>(() => {
    const opponent = initialGame?.opponent
    if (opponent?.kind !== 'common_replies') return { mode: 'rank', rank: 1, from: 1, to: 2 }
    return { mode: opponent.from === opponent.to ? 'rank' : 'range', rank: opponent.from, from: opponent.from, to: opponent.to }
  })
  // What the owner typed; until they type, the rating of a reopened game or the standard rating.
  const [typedRating, setRating] = useState<string | null>(initialGame === null ? null : String(initialGame.rating))
  const rating = typedRating ?? (savedGames === null ? '' : String(savedGames.ratings.standard))
  const [busy, setBusy] = useState<'starting' | 'move' | 'reply' | 'flip' | 'takeBack' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [replyError, setReplyError] = useState<string | null>(null)
  // A move that could not be played is taken off the board by drawing it afresh.
  const [boardKey, setBoardKey] = useState(0)
  // Hidden until asked for (owner request, 2026-12-09): the reply settings, the Lichess list in
  // Auto, and the most played moves beside Stockfish's two best before the owner's last move. Each
  // stays as the owner left it for the rest of the visit.
  const [showSettings, setShowSettings] = useState(false)
  const [showReplyList, setShowReplyList] = useState(false)
  const [showMoveChoices, setShowMoveChoices] = useState(false)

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

  // An unsaved game is discarded when its page is left (owner decision, 2026-12-03). Before an
  // unfinished one is lost to a reload or a closed tab, the browser asks for confirmation.
  const unsaved = useRef(false)
  const unfinished = useRef(false)
  useLayoutEffect(() => {
    unsaved.current = game !== null && !game.saved
    unfinished.current = game !== null && game.phase !== 'finished'
  })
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

  const limits = savedGames?.ratings ?? null
  const ratingValue = Number(rating)
  const ratingError = limits === null
    ? null
    : rating.trim() === '' || !Number.isInteger(ratingValue)
      ? 'Enter a whole number.'
      : ratingValue < limits.lowest || ratingValue > limits.highest
        ? `Choose a rating from ${limits.lowest} to ${limits.highest}.`
        : null
  const rangeError = reply.mode === 'range' && reply.from > reply.to ? 'The first rank cannot come after the last.' : null
  const settingsReady = limits !== null && ratingError === null && rangeError === null
  const opponent: Opponent = reply.mode === 'rank'
    ? { kind: 'common_replies', from: reply.rank, to: reply.rank }
    : { kind: 'common_replies', from: reply.from, to: reply.to }

  // The position on the board: the game's, or before a game the standard start or the chosen game
  // at the move it is stepped to.
  const review = game === null && chosen !== null && typeof chosenGame.review === 'object' ? chosenGame.review : null
  const index = chosenGame.index
  const plies = review?.plies ?? []
  const tooLate = review !== null && index > MAX_START_PLY
  const previewFen = review === null ? START_FEN : index === 0 ? review.initialFen : plies[index - 1].fen
  const fen = game?.fen ?? previewFen
  const orientation: Side = game?.ownerSide ?? side
  const whiteToMove = fen.split(' ')[1] === 'w'
  const turn: Turn = game === null
    ? whiteToMove === (side === 'white') ? 'owner' : 'opponent'
    : game.phase === 'finished' ? 'over' : game.phase === 'owner_to_move' ? 'owner' : 'opponent'
  const previewReady = game === null && (chosen === null || review !== null) && !tooLate
  const canStart = previewReady && settingsReady && busy === null

  const update = useCallback((next: Game) => setGame(next), [])

  /** Hands a lost session to the shell, reloads the game after a stale request, or says what went wrong. */
  const fail = useCallback(async (failure: unknown, fallback: string, show: (text: string) => void, current: Game | null) => {
    if (reportSessionFailure(failure, onSessionFailure)) return
    if (failure instanceof GameRequestError && failure.code === 'stale' && current !== null) {
      try {
        update(await loadGame(current.id))
        show('The game had already moved on, perhaps in another tab. It is shown as it is now.')
      } catch {
        show('The game could not be loaded. Try again.')
      }
      return
    }
    show(failureText(failure, fallback))
  }, [onSessionFailure, update])

  /** Starts a game at the position on the board, with the owner playing {@code owner}. */
  const begin = async (owner: Side): Promise<Game | null> => {
    let started: Game | null = null
    try {
      started = review !== null && chosen !== null
        ? await startFromGame(chosen, index, ratingValue, opponent)
        : await startGame(owner, ratingValue, opponent)
      return started.ownerSide === owner ? started : await switchSide(started)
    } catch (error) {
      // A game started but not handed the owner's side is not shown, so it is discarded here.
      if (started !== null) void deleteGame(started.id).catch(() => undefined)
      setBoardKey((key) => key + 1)
      if (reportSessionFailure(error, onSessionFailure)) return null
      setMessage(error instanceof GameRequestError && error.code === 'game_not_found'
        ? 'A game cannot start there: the game may have ended at that move, or it is no longer stored. Choose another position.'
        : 'The game could not be started. Nothing has changed; try again.')
      return null
    }
  }

  /** Begins the game when the opponent moves first; in Auto, their reply follows at once. */
  const beginForOpponent = async (owner: Side) => {
    setBusy('starting')
    const started = await begin(owner)
    if (started !== null) update(started)
    setBusy(null)
  }

  /** Plays a move on the board: the owner's, or in Manual the opponent's; the first one starts the game. */
  const play = async (move: string) => {
    if (busy !== null) return
    setMessage(null)
    setReplyError(null)
    let current = game
    if (current === null) {
      if (!canStart) return
      setBusy('starting')
      current = await begin(side)
      if (current === null) {
        setBusy(null)
        return
      }
      update(current)
    }
    const ownerMove = current.phase === 'owner_to_move'
    setBusy(ownerMove ? 'move' : 'reply')
    try {
      if (ownerMove) {
        update(await commitMove(current, 'cues', NO_CHECKLIST, move))
      } else {
        update(await chooseReply(current, move))
      }
    } catch (failure) {
      setBoardKey((key) => key + 1)
      await fail(failure, ownerMove ? 'Your move could not be saved.' : 'That reply could not be played.', setMessage, current)
    } finally {
      setBusy(null)
    }
  }

  /** Asks for the opponent's reply with the current choices (Auto). */
  const askReply = async (current: Game) => {
    setBusy('reply')
    setReplyError(null)
    try {
      update(await requestReply(current, opponent, ratingValue))
    } catch (failure) {
      await fail(failure, 'Your opponent could not move.', setReplyError, current)
    } finally {
      setBusy(null)
    }
  }

  // In Auto, the opponent replies as soon as it is their turn, once for each position and side.
  const asked = useRef<string | null>(null)
  const askLatest = useEffectEvent((current: Game) => askReply(current))
  const replyKey = game === null || game.phase !== 'engine_to_move' ? null : `${game.id}-${game.ply}-${game.ownerSide}`
  useEffect(() => {
    if (replyKey === null || manual || !settingsReady || game === null || asked.current === replyKey) return
    asked.current = replyKey
    void askLatest(game)
  }, [replyKey, manual, settingsReady, game])

  /** Flipping the board hands the owner the other side; in Auto, the opponent then moves if it is their turn. */
  const flip = async () => {
    if (busy !== null) return
    setMessage(null)
    if (game === null) {
      const next: Side = side === 'white' ? 'black' : 'white'
      setSide(next)
      // It was the owner's turn, so it is now the opponent's: in Auto, the game begins with their reply.
      if (!manual && canStart && turn === 'owner') await beginForOpponent(next)
      return
    }
    if (game.phase === 'finished') {
      setMessage('A finished game cannot switch sides. Take a move back, or go to the starting position.')
      return
    }
    setBusy('flip')
    try {
      update(await switchSide(game))
    } catch (failure) {
      await fail(failure, 'The board could not be flipped.', setMessage, game)
    } finally {
      setBusy(null)
    }
  }

  /** Back to the standard starting position for a new game; an unsaved game is discarded. */
  const reset = () => {
    if (game !== null && !game.saved) void deleteGame(game.id).catch(() => undefined)
    setGame(null)
    setChosen(null)
    setSide('white')
    setMessage(null)
    setReplyError(null)
    setBoardKey((key) => key + 1)
    asked.current = null
    void loadSaved()
  }

  const takeBackTo = async (ply: number) => {
    if (game === null || busy !== null) return
    setBusy('takeBack')
    setMessage(null)
    try {
      update(await takeBack(game, ply))
      // The same move number and side come round again after a take-back: the opponent replies anew.
      asked.current = null
    } catch (failure) {
      await fail(failure, 'The move could not be taken back.', setMessage, game)
    } finally {
      setBusy(null)
    }
  }

  /** Opens one of the owner's games on the board, just before their first mistake. */
  const choose = (entry: CatalogGame) => {
    if (game !== null && !game.saved) void deleteGame(game.id).catch(() => undefined)
    setGame(null)
    setChosen(entry)
    setSide(entry.ownerColor)
    setMessage(null)
    setBoardKey((key) => key + 1)
  }

  /** Stars or unstars a game in both lists, and puts the star back if the change fails. */
  const toggleFavorite = async (entry: CatalogGame) => {
    if (typeof startGames !== 'object' || starring !== null) return
    const key = gameKey(entry)
    setStarring(key)
    setMessage(null)
    const favorite = !startGames.favorites.some((item) => gameKey(item.game) === key)
    const before = startGames
    const mark = (item: StartGame) => gameKey(item.game) === key ? { ...item, favorite } : item
    setStartGames({
      recent: before.recent.map(mark),
      favorites: favorite
        ? [{ game: entry, favorite: true }, ...before.favorites]
        : before.favorites.filter((item) => gameKey(item.game) !== key),
    })
    try {
      await setFavorite(entry, favorite)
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
      await loadSaved()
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
  const lastOwn = game === null ? null : lastOwnerMove(game)
  // The last move's review names the better move, so it is hidden while the owner moves again where
  // a move was taken back.
  const showReview = game !== null && lastOwn !== null && !(turn === 'owner' && game.retriedHere.length > 0)
  const boardPlayable = busy === null && (game === null
    ? canStart && (turn === 'owner' || manual)
    : turn === 'owner' || turn === 'over' || (turn === 'opponent' && manual))
  const hint = boardHint({ game, turn, manual, busy, chosen, review, tooLate })
  const evaluation = lastOwn === null ? null : evaluationAfter(lastOwn)
  const replies = (
    <RepliesPanel
      game={game}
      fen={fen}
      turn={turn}
      manual={manual}
      reply={reply}
      rating={rating}
      ratingError={ratingError}
      rangeError={rangeError}
      limits={limits}
      showSettings={showSettings}
      showList={showReplyList}
      onShowSettings={setShowSettings}
      onShowList={setShowReplyList}
      asking={busy === 'reply' && !manual}
      error={replyError}
      canChoose={busy === null && (game !== null || canStart)}
      onManual={setManual}
      onReply={setReply}
      onRating={setRating}
      onChoose={(move) => void play(move)}
      onAskAgain={() => {
        if (game !== null) void askReply(game)
      }}
    />
  )

  return (
    <div className={styles.page}>
      <a className={styles.backLink} href="#/training/thinking">Back to Training dashboard</a>
      {/* The page title names the mode; a hidden second-level heading keeps the headings in order. */}
      <h2 className={styles.visuallyHidden}>The board</h2>
      <div className={styles.playArea}>
        <div className={styles.board} data-active-board>
          <div className={styles.boardRow}>
            {evaluation !== null && <EvaluationBar evaluation={evaluation} orientation={orientation} />}
            <div
              className={styles.boardFocus}
              role="group"
              aria-label={navigation === null ? 'The board' : 'Board navigation. Use the arrow keys, Home, and End to move through your game.'}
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
                label={`Guided Game: you play ${orientation}. ${hint}`}
                disabled={!boardPlayable}
                solution={null}
                initialLastMove={game?.lastMove ?? (review === null || index === 0 ? null : plies[index - 1].uci)}
                navigation={navigation}
                actions={(
                  <>
                    <button className={styles.secondaryButton} type="button" disabled={busy !== null} onClick={reset}>
                      Starting position
                    </button>
                    <button className={styles.secondaryButton} type="button" disabled={busy !== null} onClick={() => void flip()}>
                      Flip board
                    </button>
                    {game === null && turn === 'opponent' && !manual && (
                      <button className={styles.primaryButton} type="button" disabled={!canStart} onClick={() => void beginForOpponent(side)}>
                        Let your opponent move
                      </button>
                    )}
                  </>
                )}
                onMove={(move) => {
                  if (turn === 'over') return true
                  void play(move)
                  return true
                }}
              />
            </div>
          </div>
          <p className={styles.reason} aria-live="polite">{hint}</p>
          {message !== null && <p className={styles.error} role="alert">{message}</p>}
        </div>
        {/* Left of the board: what happened, and the verdict on the owner's last move. */}
        <div className={styles.sideBox} data-area="left">
          <div className={styles.sideBoxInner}>
            <GameStatus
              game={game}
              turn={turn}
              chosen={game === null ? chosen : null}
              review={review}
              index={index}
              onChooseAnother={reset}
            />
            {showReview && game !== null && lastOwn !== null && (
              <LastMoveReview
                game={game}
                move={lastOwn}
                busy={busy !== null}
                showChoices={showMoveChoices}
                onShowChoices={setShowMoveChoices}
                onTakeBack={(ply) => void takeBackTo(ply)}
              />
            )}
          </div>
        </div>
        {/* Right of the board: the opponent's replies. */}
        <div className={styles.sideBox} data-area="right">
          <div className={styles.sideBoxInner}>{replies}</div>
        </div>
        {game !== null && (
          <div className={styles.underBoard}>
            <GameRecord
              key={game.id}
              game={game}
              busy={busy !== null}
              onGame={update}
              onTakeBack={(ply) => void takeBackTo(ply)}
              onSessionFailure={onSessionFailure}
            />
          </div>
        )}
      </div>
      {typeof startGames === 'object' && (startGames.recent.length > 0 || startGames.favorites.length > 0) && (
        <>
          <StartGameGrid
            title="Your last 10 analyzed games"
            empty="No analyzed games yet. Analyze your moves in a game under Games to see it here."
            games={startGames.recent}
            chosen={game === null ? chosen : null}
            onChoose={choose}
            starring={starring}
            onFavorite={(entry) => void toggleFavorite(entry)}
          />
          <StartGameGrid
            title="Favorites"
            empty="No favorites yet. Star a game here or under Games to keep it here."
            games={startGames.favorites}
            chosen={game === null ? chosen : null}
            onChoose={choose}
            starring={starring}
            onFavorite={(entry) => void toggleFavorite(entry)}
          />
        </>
      )}
      {typeof startGames === 'object' && startGames.recent.length === 0 && startGames.favorites.length === 0 && (
        <p className={styles.reason}>
          No games of yours to start from yet. Analyze your games under Games, or star one there as a favorite.
        </p>
      )}
      {startGames === 'failed' && <p className={styles.reason} role="status">Your games could not be loaded.</p>}
      <section className={styles.panel} aria-labelledby="saved-games-title">
        <h3 id="saved-games-title">Saved games</h3>
        {savedState === 'loading' && <p>Loading saved games…</p>}
        {savedState === 'failed' && (
          <div role="alert">
            <p>Saved games could not be loaded.</p>
            <button className={styles.textButton} type="button" onClick={() => void loadSaved()}>Retry</button>
          </div>
        )}
        {savedState === 'ready' && savedGames !== null && savedGames.games.length === 0 && <p>No saved games yet.</p>}
        {savedState === 'ready' && savedGames !== null && savedGames.games.length > 0 && (
          <ul className={styles.positionList}>
            {savedGames.games.map((entry) => (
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

/** What to do now, in one line under the board. */
function boardHint({
  game,
  turn,
  manual,
  busy,
  chosen,
  review,
  tooLate,
}: {
  game: Game | null
  turn: Turn
  manual: boolean
  busy: string | null
  chosen: CatalogGame | null
  review: GameReview | null
  tooLate: boolean
}) {
  if (busy === 'starting') return 'Starting the game…'
  if (busy === 'move') return 'Stockfish is checking your move…'
  if (busy === 'reply' && !manual) return 'Your opponent is choosing a reply…'
  if (game === null && chosen !== null && review === null) return 'Loading your game…'
  if (tooLate) return `A game can start only within its first ${MAX_START_PLY / 2} moves for each side. Step back to start.`
  if (turn === 'over') return 'The game is over. Play moves to explore, take a move back, or go to the starting position.'
  if (turn === 'owner') return game === null ? 'Play your first move on the board to start.' : 'Your move: play it on the board.'
  if (manual) return 'Choose your opponent’s reply from the list, or play it on the board.'
  return game === null ? 'Your opponent moves first here.' : 'Your opponent is to move.'
}

/**
 * What the box says above the replies, only when there is something to say: the result of a
 * finished game, the owner's game opened on the board, or a move taken back here.
 */
function GameStatus({
  game,
  turn,
  chosen,
  review,
  index,
  onChooseAnother,
}: {
  game: Game | null
  turn: Turn
  chosen: CatalogGame | null
  review: GameReview | null
  index: number
  onChooseAnother: () => void
}) {
  const mistake = review === null ? null : firstMistake(review)
  const moveName = (ply: number) => review === null ? '' : `${plyNumber(ply - 1, review.initialFen)}${review.plies[ply - 1].san}`
  const over = turn === 'over' && game !== null
  const retried = game !== null && turn === 'owner' && game.retriedHere.length > 0
  if (!over && chosen === null && !retried) return null
  return (
    <section className={`${styles.panel} ${styles.compact}`} aria-labelledby="game-status-title">
      {over && (
        <>
          <h3 id="game-status-title">Game over{game.title ? `: ${game.title}` : ''}</h3>
          <p className={styles.result}>{resultSentence(game)}</p>
        </>
      )}
      {chosen !== null && (
        <>
          <h3 id="game-status-title">{gameTitle(chosen)}</h3>
          {review === null ? <p role="status">Loading your game…</p> : (
            <p>
              {index === 0 ? 'The starting position' : `After ${moveName(index)}`}.
              {mistake !== null && index === mistake.ply - 1 && ` Just before your first mistake, ${moveName(mistake.ply)} (${mistake.label}).`}
              {' '}Step through it with the board&rsquo;s buttons or the arrow keys.
            </p>
          )}
          <button className={styles.textButton} type="button" onClick={onChooseAnother}>Back to the starting position</button>
        </>
      )}
      {retried && (
        <>
          <h3 id="game-status-title">Move taken back</h3>
          <p>
            You took back a move here. Before, you played{' '}
            <span className={styles.move}>{game.retriedHere.map((attempt) => attempt.moveSan).join(', ')}</span>.
            Stockfish&rsquo;s review of {game.retriedHere.length === 1 ? 'it' : 'them'} appears again after your next move here.
          </p>
        </>
      )}
    </section>
  )
}

/**
 * The opponent's replies: Auto plays the most played reply at the chosen rank, or at random within
 * a range, with Stockfish where none was played; Manual lets the owner choose from the Lichess list.
 * In Auto the settings and the list are hidden until asked for (owner request, 2026-12-09); in
 * Manual the list shows on the opponent's turn, to choose from. The list is the opponent's on their
 * turn, and afterwards the one the last reply came from: never the owner's own options.
 */
function RepliesPanel({
  game,
  fen,
  turn,
  manual,
  reply,
  rating,
  ratingError,
  rangeError,
  limits,
  showSettings,
  showList,
  onShowSettings,
  onShowList,
  asking,
  error,
  canChoose,
  onManual,
  onReply,
  onRating,
  onChoose,
  onAskAgain,
}: {
  game: Game | null
  fen: string
  turn: Turn
  manual: boolean
  reply: ReplySettings
  rating: string
  ratingError: string | null
  rangeError: string | null
  limits: SavedGames['ratings'] | null
  showSettings: boolean
  showList: boolean
  onShowSettings: (show: boolean) => void
  onShowList: (show: boolean) => void
  asking: boolean
  error: string | null
  canChoose: boolean
  onManual: (manual: boolean) => void
  onReply: (reply: ReplySettings) => void
  onRating: (rating: string) => void
  onChoose: (move: string) => void
  onAskAgain: () => void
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
  const lastReply = game === null ? undefined
    : [...game.moves].reverse().find((move) => !move.byOwner && move.ply >= game.openingPlies)
  const lastReplyBefore = game !== null && lastReply !== undefined ? positionBefore(game, lastReply.ply) : null
  // A setting that needs fixing is never hidden.
  const settingsOpen = !manual && (showSettings || ratingError !== null || rangeError !== null)
  // In Manual the owner chooses from the list, so it is always there on the opponent's turn.
  const choosing = manual && turn === 'opponent'
  const listOpen = choosing || showList
  const settingsId = useId()
  const listId = useId()
  const auto = reply.mode === 'rank'
    ? reply.rank === 1 ? 'the most played reply' : `the ${ordinal(reply.rank)} most played reply`
    : `a reply ranked ${ordinal(reply.from)} to ${ordinal(reply.to)} most played, at random`
  return (
    <section className={`${styles.panel} ${styles.compact}`} aria-labelledby="replies-title">
      <div className={styles.repliesHeader}>
        <h3 id="replies-title">Your opponent&rsquo;s replies</h3>
        <button
          className={manual ? styles.primaryButton : styles.secondaryButton}
          type="button"
          aria-pressed={manual}
          onClick={() => onManual(!manual)}
        >
          Manual
        </button>
      </div>
      <p className={styles.reason}>
        {manual
          ? 'You choose each reply from the most played moves, or play it on the board.'
          : `Auto: ${auto} at ${COMMON_REPLY_RANGE}${ratingError === null && rating !== '' ? `; Stockfish ${rating} where none were played` : ''}.`}
      </p>
      <div className={styles.actions}>
        {!manual && (
          <button
            className={styles.textButton}
            type="button"
            aria-expanded={settingsOpen}
            aria-controls={settingsOpen ? settingsId : undefined}
            onClick={() => onShowSettings(!showSettings)}
          >
            Reply settings
          </button>
        )}
        {!choosing && (
          <button
            className={styles.textButton}
            type="button"
            aria-expanded={listOpen}
            aria-controls={listOpen ? listId : undefined}
            onClick={() => onShowList(!showList)}
          >
            Most played moves
          </button>
        )}
      </div>
      {settingsOpen && (
        <fieldset id={settingsId} className={styles.rangeFields}>
          <legend>Which reply</legend>
          <div className={styles.replyOption}>
            <label className={styles.check}>
              <input type="radio" name="guided-game-reply" checked={reply.mode === 'rank'} onChange={() => onReply({ ...reply, mode: 'rank' })} />
              Always the same rank
            </label>
            {rankSelect('Rank', reply.rank, (rank) => onReply({ ...reply, rank }), reply.mode !== 'rank')}
          </div>
          <div className={styles.replyOption}>
            <label className={styles.check}>
              <input type="radio" name="guided-game-reply" checked={reply.mode === 'range'} onChange={() => onReply({ ...reply, mode: 'range' })} />
              At random between
            </label>
            {rankSelect('From', reply.from, (from) => onReply({ ...reply, from }), reply.mode !== 'range')}
            {rankSelect('To', reply.to, (to) => onReply({ ...reply, to }), reply.mode !== 'range')}
          </div>
          {rangeError !== null && <p className={styles.error} role="alert">{rangeError}</p>}
          <label className={styles.field}>
            <span>Stockfish rating where no games are left</span>
            <input
              type="number"
              inputMode="numeric"
              min={limits?.lowest}
              max={limits?.highest}
              value={rating}
              disabled={limits === null}
              onChange={(event) => onRating(event.target.value)}
            />
          </label>
          <small>
            Rank 1 is the move played most often. Where fewer replies were played, the least played of them is used.
            {limits !== null && ` Stockfish's rating: ${limits.lowest} to ${limits.highest}.`}
          </small>
          {ratingError !== null && <p className={styles.error} role="alert">{ratingError}</p>}
        </fieldset>
      )}
      {asking && <p role="status">Looking up the most played replies at {COMMON_REPLY_RANGE}…</p>}
      {error !== null && (
        <>
          <p className={styles.error} role="alert">{error}</p>
          <button className={styles.primaryButton} type="button" onClick={onAskAgain}>Ask again</button>
        </>
      )}
      {listOpen && (
        <div id={listId}>
          {turn === 'opponent' ? (
            <CommonMoves
              key={fen}
              fen={fen}
              played={null}
              title="Most played here"
              onChoose={manual && canChoose ? onChoose : null}
            />
          ) : game !== null && lastReply !== undefined && lastReplyBefore !== null ? (
            <CommonMoves
              key={lastReplyBefore}
              fen={lastReplyBefore}
              played={lastReply.move}
              title={`Before your opponent’s ${plyNumber(lastReply.ply, game.startFen)}${lastReply.san}`}
              onChoose={null}
            />
          ) : (
            <p className={styles.reason}>The most played replies show on your opponent&rsquo;s turn.</p>
          )}
        </div>
      )}
    </section>
  )
}

/** The owner's games as cards, three to a row, each opening on the board. */
function StartGameGrid({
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
function useChosenGame(game: CatalogGame | null, onSessionFailure: SessionFailure) {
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

/**
 * The evaluation bar's reading (owner request, 2026-12-10): Stockfish's evaluation after the
 * owner's last move, from the search that judged it, kept until their next move. It never reads
 * the position the owner is about to move in, so it gives nothing away. Null before the first
 * move, and for a move kept before scores were stored.
 */
function evaluationAfter(move: GameMove): BarEvaluation | null {
  const review = move.attempts.find((attempt) => attempt.state === 'kept')?.review ?? null
  if (review === null) return null
  // A move that ended the game has no score: the bar shows the result.
  const ended = review.answerLine.length === 0
  if (!ended && review.whiteCpAfter === null && review.whiteMateAfter === null) return null
  return { whiteExpected: review.whiteExpectedAfter, whiteCp: review.whiteCpAfter, whiteMate: review.whiteMateAfter }
}

/** The owner's last move of the game itself, not one played before it began; null before the first. */
function lastOwnerMove(game: Game): GameMove | null {
  return [...game.moves].reverse().find((move) => move.byOwner && move.ply >= game.openingPlies) ?? null
}

/**
 * The exact position before the move at {@code ply}, as the server keeps it: castling rights and
 * the en passant square matter when Lichess looks the position up.
 */
function positionBefore(game: Game, ply: number) {
  return ply === 0 ? game.startFen : game.moves[ply - 1].fen
}

/**
 * Stockfish's verdict on the owner's last move, shown as soon as it is played. Only an error, or
 * an OK move that was not Stockfish's first choice, is named, with the better move (owner request,
 * 2026-12-09); an error also gets its line and Stockfish's answer. The move can be taken back. On
 * request, what players at 1400–1999 played there is shown beside Stockfish's two best moves.
 */
function LastMoveReview({
  game,
  move,
  busy,
  showChoices,
  onShowChoices,
  onTakeBack,
}: {
  game: Game
  move: GameMove
  busy: boolean
  showChoices: boolean
  onShowChoices: (show: boolean) => void
  onTakeBack: (ply: number) => void
}) {
  const choicesId = useId()
  const kept = move.attempts.find((attempt) => attempt.state === 'kept')
  const before = positionBefore(game, move.ply)
  if (kept === undefined || kept.review === null) return null
  const review = kept.review
  const name = `${plyNumber(move.ply, game.startFen)}${move.san}`
  const playedBest = review.bestLine[0] === move.move
  const heading = verdictHeading(name, review, playedBest)
  const error = review.label !== 'none' || review.mateEvent !== 'none'
  const detail = verdictDetail(review)
  return (
    <section className={`${styles.panel} ${styles.compact}`} data-state="feedback" aria-labelledby="last-move-title">
      {/* The buttons come first on screen and the verdict beside them when it fits (owner request,
          2026-12-10); in the document the verdict comes first, so its heading leads the panel. */}
      <div className={styles.verdictRow}>
        <div className={styles.verdict} aria-live="polite">
          {heading === null
            ? <h3 id="last-move-title" className={styles.visuallyHidden}>{name}</h3>
            : <h3 id="last-move-title">{heading}</h3>}
          {detail !== '' && <p>{detail}</p>}
          {!playedBest && (
            <dl className={styles.referenceMoves}>
              <div>
                <dt>Better was</dt>
                <dd className={styles.move}>{moveText(before, review.bestLineSan[0])}</dd>
              </div>
              {error && review.bestLineSan.length > 1 && (
                <div>
                  <dt>Its line</dt>
                  <dd className={styles.move}>{lineText(before, review.bestLineSan)}</dd>
                </div>
              )}
              {error && review.answerLineSan.length > 0 && (
                <div>
                  <dt>Stockfish&rsquo;s answer to {move.san}</dt>
                  <dd className={styles.move}>{lineTextAt(turnAfterMove(before), review.answerLineSan)}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
        <div className={styles.actions}>
          <button
            className={styles.primaryButton}
            type="button"
            aria-expanded={showChoices}
            aria-controls={showChoices ? choicesId : undefined}
            onClick={() => onShowChoices(!showChoices)}
          >
            Most played and Stockfish&rsquo;s best
          </button>
          <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => onTakeBack(move.ply)}>
            Take back {move.san}
          </button>
        </div>
      </div>
      {showChoices && (
        <div id={choicesId} className={styles.moveChoices}>
          <CommonMoves key={before} fen={before} played={move.move} title={`Most played before your ${name}`} onChoose={null} />
          <section className={styles.commonMovesBlock} aria-labelledby={`${choicesId}-best`}>
            <h4 id={`${choicesId}-best`}>Stockfish&rsquo;s best before your {name}</h4>
            <ol className={styles.bestMoves}>
              <li>
                <span className={styles.move}>{lineText(before, review.bestLineSan)}</span>
                {playedBest && <span className={styles.playedMark}> played</span>}
              </li>
              {review.secondLineSan.length > 0 && (
                <li>
                  <span className={styles.move}>{lineText(before, review.secondLineSan)}</span>
                  {review.secondLine[0] === move.move && <span className={styles.playedMark}> played</span>}
                </li>
              )}
            </ol>
            {review.secondLineSan.length === 0 && (
              <p className={styles.reason}>No second move from Stockfish was kept for this move.</p>
            )}
          </section>
        </div>
      )}
    </section>
  )
}

/**
 * What Lichess Rapid players rated 1400–1999 played in a position, the most played first, with the
 * move played in the game marked. With {@code onChoose}, each move is a button that plays it.
 */
function CommonMoves({
  fen,
  played,
  title,
  onChoose,
}: {
  fen: string
  played: string | null
  title: string
  onChoose: ((move: string) => void) | null
}) {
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
    <section className={styles.commonMovesBlock} aria-labelledby={id}>
      <h4 id={id}>{title}</h4>
      {state === 'loading' && <p className={styles.reason} role="status">Loading the most played moves…</p>}
      {state === 'failed' && <p className={styles.reason} role="status">The most played moves could not be loaded from Lichess.</p>}
      {typeof state === 'object' && state.length === 0 && (
        <p className={styles.reason}>No players at {COMMON_REPLY_RANGE} reached this position in Lichess Rapid games.</p>
      )}
      {typeof state === 'object' && state.length > 0 && (
        <table className={styles.commonMovesTable}>
          <caption className={styles.visuallyHidden}>{title}: the most played moves at {COMMON_REPLY_RANGE}</caption>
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
              const isPlayed = played !== null && (move.uci === played || normalCastling(move.uci) === played)
              const count = gameCount(move.results)
              return (
                <tr key={move.uci} data-played={isPlayed || undefined}>
                  <td className={styles.move}>{index + 1}</td>
                  <th scope="row" className={styles.move}>
                    {onChoose === null ? move.san : (
                      <button className={styles.textButton} type="button" onClick={() => onChoose(normalCastling(move.uci))}>
                        Play {move.san}
                      </button>
                    )}
                    {isPlayed && <span className={styles.playedMark}> played</span>}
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
            It stays under Saved games until you delete it.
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
