import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { boardStepForKey, InteractiveChessBoard, type StepTo } from '../../shared/chess/ChessBoard'
import { EvaluationBar } from '../../shared/chess/EvaluationBar'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { FavoriteRequestError, favoriteFailureText, setFavorite } from '../games/favoriteGames'
import type { CatalogGame } from '../games/gameCatalog'
import { gameKey } from '../games/gameRef'
import { START_FEN } from '../openings/openingExplorer'
import {
  chooseReply,
  commitMove,
  deleteGame,
  GameRequestError,
  loadGame,
  loadStartGames,
  loadSavedGames,
  requestReply,
  startFromGame,
  startGame,
  switchSide,
  takeBack,
  type GuidedGame as Game,
  type Opponent,
  type StartGame,
  type StartGames,
  type SavedGames,
  type Side,
} from './guidedGameApi'
import { failureText } from './guidedGameText'
import { GUIDED_GAME } from './guidedGameRoute'
import { boardHint, evaluationAfter, lastOwnerMove, MAX_START_PLY, type Turn } from './guidedGamePosition'
import { GameRecord } from './GuidedGameRecord'
import { LastMoveReview } from './GuidedGameLastMove'
import { RepliesPanel, type ReplySettings } from './GuidedGameReplies'
import { SavedGuidedGames } from './GuidedGameSaved'
import { StartGameGrid, useChosenGame } from './GuidedGameStart'
import { GameStatus } from './GuidedGameStatus'
import { useUnsavedGameDiscard } from './useUnsavedGameDiscard'
import styles from './ThinkingPractice.module.css'
import { STEPS, type Answer, type Step } from './thinkingPracticeApi'
import { reportSessionFailure, type ConnectionState, type SessionFailure } from './thinkingPracticeParts'

export { GUIDED_GAME, savedGameHref } from './guidedGameRoute'

/**
 * The routine answers sent with every move. The page shows no checklist (owner request,
 * 2026-12-09), so each step is recorded as not ticked; the server's answer format is unchanged.
 */
const NO_CHECKLIST = Object.fromEntries(STEPS.map((step) => [step, { text: '', notSure: true }])) as Record<Step, Answer>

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

  useUnsavedGameDiscard(game)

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

  /** Deletes a saved game; true once it is gone. */
  const remove = async (id: number) => {
    try {
      await deleteGame(id)
      await loadSaved()
      return true
    } catch (error) {
      if (!reportSessionFailure(error, onSessionFailure)) setMessage('The game could not be deleted. Try again.')
      return false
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
      <SavedGuidedGames state={savedState} games={savedGames} onRetry={() => void loadSaved()} onDelete={remove} />
    </div>
  )
}
