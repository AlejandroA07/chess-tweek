import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import { useQuery } from '@tanstack/react-query'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { boardStepForKey, type StepTo } from '../../shared/chess/boardSteps'
import { EvaluationBar } from '../../shared/chess/EvaluationBar'
import { PRACTICE_GAMES } from '../games/gameLists'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { GameRequestError, loadGame, loadSavedGames, type GuidedGame as Game, type SavedGames } from './guidedGameApi'
import { GUIDED_GAME } from './guidedGameRoute'
import { boardHint, evaluationAfter, lastOwnerMove } from './guidedGamePosition'
import { GameRecord } from './GuidedGameRecord'
import { LastMoveReview } from './GuidedGameLastMove'
import { RepliesPanel } from './GuidedGameReplies'
import { StartGameGrid, useStartGames } from './GuidedGameStart'
import { GameStatus } from './GuidedGameStatus'
import { useGuidedPlay } from './useGuidedPlay'
import { useReplySettings } from './useReplySettings'
import styles from './ThinkingPractice.module.css'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import { AccountPending, type AccountAccess } from '../../shared/ui/AccountPending'

export { GUIDED_GAME, savedGameHref } from './guidedGameRoute'

export function GuidedGame({
  connectionState,
  lichessMissing,
  gameId,
  onSessionFailure,
}: {
  connectionState: AccountAccess
  lichessMissing: boolean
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

  if (connectionState !== 'connected') return <AccountPending access={connectionState} />
  if (loadState === 'loading') {
    return (
      <section className={styles.panel} aria-live="polite">
        <p className={styles.eyebrow}>Practice positions</p>
        <h2>Loading the game…</h2>
      </section>
    )
  }
  if (loadState === 'missing' || loadState === 'failed') {
    return (
      <section className={styles.panel}>
        <p className={styles.eyebrow}>Practice positions</p>
        <h2>{loadState === 'missing' ? 'That game is not available' : 'The game could not be loaded'}</h2>
        <p>{loadState === 'missing' ? 'It may have been deleted, or it was never saved.' : 'Nothing has changed; try again later.'}</p>
        <Link className={styles.secondaryLink} to={routePath(GUIDED_GAME)}>Return to Practice positions</Link>
      </section>
    )
  }
  return (
    <GuidedBoard
      key={saved?.id ?? 'new'}
      initialGame={saved}
      lichessMissing={lichessMissing}
      onSessionFailure={onSessionFailure}
    />
  )
}

/**
 * Practice positions on one screen (owner request, 2026-12-09): a board ready to play from the starting
 * position, as tall as the window. To its left, the verdict on the owner's last move, then the
 * board's buttons with Starting position and Flip board; to its right, the evaluation bar, the
 * opponent's replies (Auto, by rank, or Manual, chosen from the Lichess list), then the game record
 * (owner request, 2026-12-27); the owner's games under it. A game begins
 * with the first move made, the owner's or, in Manual, the opponent's. Flipping the board hands
 * the owner the other side, before or during a game.
 */
function GuidedBoard({
  initialGame,
  lichessMissing,
  onSessionFailure,
}: {
  initialGame: Game | null
  lichessMissing: boolean
  onSessionFailure: SessionFailure
}) {
  const savedQuery = useQuery({ queryKey: ['guided-game', 'saved'], queryFn: ({ signal }) => loadSavedGames(signal) })
  const savedLost = useReadFailure(savedQuery, reportSessionFailure, onSessionFailure, ignoreFailure)
  const savedView = queryView(savedQuery, savedLost === true)
  const savedGames: SavedGames | null = savedView.kind === 'ready' ? savedView.data : null
  const { refetch: refetchSaved } = savedQuery
  const loadSaved = useCallback(async () => {
    await refetchSaved()
  }, [refetchSaved])
  const replySettings = useReplySettings(initialGame, savedGames)
  const { manual, setManual, reply, setReply, rating, setRating, limits, rangeError } = replySettings
  const {
    game, update, side, chosen, chosenGame, review, index, plies, tooLate, fen, orientation, turn, canStart,
    busy, message, setMessage, replyError, boardKey,
    play, askReply, beginForOpponent, flip, reset, takeBackTo, choose,
  } = useGuidedPlay({ initialGame, settings: replySettings, loadSaved, onSessionFailure })
  const { startGames, starring, toggleFavorite, retryStartGames } = useStartGames(onSessionFailure, setMessage)
  // Hidden until asked for (owner request, 2026-12-09): the reply settings, the Lichess list in
  // Auto, and the most played moves beside Stockfish's two best before the owner's last move. Each
  // stays as the owner left it for the rest of the visit.
  const [showSettings, setShowSettings] = useState(false)
  const [showReplyList, setShowReplyList] = useState(false)
  const [showMoveChoices, setShowMoveChoices] = useState(false)
  // The box to the left of the board that holds the board's buttons.
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null)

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
      lichessMissing={lichessMissing}
      reply={reply}
      rating={rating}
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
      <Link className={`${styles.backLink} ${styles.cornerLink}`} to="/training/thinking">Back to Training dashboard</Link>
      {/* The page title names the mode; a hidden second-level heading keeps the headings in order. */}
      <h2 className={styles.visuallyHidden}>The board</h2>
      <div className={styles.playArea} data-title-beside>
        <div className={styles.board} data-active-board>
          <div className={styles.boardRow}>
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
                label={`Practice positions: you play ${orientation}. ${hint}`}
                disabled={!boardPlayable}
                solution={null}
                initialLastMove={game?.lastMove ?? (review === null || index === 0 ? null : plies[index - 1].uci)}
                navigation={navigation}
                controlsHost={controlsHost}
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
            {evaluation !== null && <EvaluationBar evaluation={evaluation} orientation={orientation} />}
          </div>
        </div>
        {/* Left of the board: what happened, the verdict on the owner's last move, and the board's buttons. */}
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
            <div className={`${styles.panel} ${styles.compact} ${styles.boardControls}`}>
              <p aria-live="polite">{hint}</p>
              {message !== null && <p className={styles.error} role="alert">{message}</p>}
              <div ref={setControlsHost} />
            </div>
          </div>
        </div>
        {/* Right of the board: the opponent's replies, then the game's record. */}
        <div className={styles.sideBox} data-area="right">
          <div className={styles.sideBoxInner}>
            {replies}
            {game !== null && (
              <GameRecord
                key={game.id}
                game={game}
                busy={busy !== null}
                // Saving or stopping a saved game changes the Saved games list below.
                onGame={(next) => {
                  update(next)
                  if (next.saved) void loadSaved()
                }}
                onTakeBack={(ply) => void takeBackTo(ply)}
                onSessionFailure={onSessionFailure}
              />
            )}
          </div>
        </div>
      </div>
      {typeof startGames === 'object' && (startGames.recent.length > 0 || startGames.favorites.length > 0) && (
        <>
          <StartGameGrid
            title="Your last 10 analyzed games"
            empty="No analyzed games yet. Open a game under Games and choose Analyze to see it here."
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
      {startGames === 'failed' && (
        <div role="alert">
          <p className={styles.reason}>Your games could not be loaded.</p>
          <button className={styles.textButton} type="button" onClick={retryStartGames}>Try again</button>
        </div>
      )}
      {savedView.kind === 'error' && (
        <div role="alert">
          <p className={styles.reason}>Stockfish&rsquo;s ratings could not be loaded, so a game cannot start yet.</p>
          <button className={styles.textButton} type="button" onClick={() => void loadSaved()}>Try again</button>
        </div>
      )}
      <Link className={styles.backLink} to={routePath(PRACTICE_GAMES)}>
        {savedGames === null || savedGames.games.length === 0 ? 'Saved games are kept in Games, under Practice Games'
          : `Open your saved games in Games, under Practice Games (${savedGames.games.length})`}
      </Link>
    </div>
  )
}
