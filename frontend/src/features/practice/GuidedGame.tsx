import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import { skipToken, useQuery } from '@tanstack/react-query'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { boardStepForKey, type StepTo } from '../../shared/chess/boardSteps'
import { EvaluationBar } from '../../shared/chess/EvaluationBar'
import { PRACTICE_GAMES } from '../games/gameLists'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { GameRequestError, loadGame, loadSavedGames, type GuidedGame as Game, type SavedGames } from './guidedGameApi'
import { boardLineHref, EXPLORER, type BoardLine } from './explorerRoute'
import { boardHint, canPlayFrom, evaluationAfter, lastMove, lastOwnerMove, positionBefore } from './guidedGamePosition'
import { ExplorerRequestError, fetchLine, START_FEN, type Line } from '../openings/openingExplorer'
import { PositionReading } from '../openings/PositionReading'
import { YourNotes } from '../openings/YourNotes'
import { openingAt } from '../games/reviewData'
import { MovesBox } from '../../shared/chess/MovesBox'
import { SaveBox } from './SaveBox'
import { LastMoveReview } from './GuidedGameLastMove'
import { RepliesPanel } from './GuidedGameReplies'
import { ReplySettingsBox } from './GuidedGameSettings'
import { StartGameGrid, useStartGames } from './GuidedGameStart'
import { GameStatus } from './GuidedGameStatus'
import { ChapterComment } from './ChapterComment'
import { useChapterOnBoard } from './useChapterOnBoard'
import { useGuidedPlay } from './useGuidedPlay'
import { useMoveVerdict } from './useMoveVerdict'
import { useReplySettings } from './useReplySettings'
import styles from './ThinkingPractice.module.css'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import { AccountPending, type AccountAccess } from '../../shared/ui/AccountPending'

export function GuidedGame({
  connectionState,
  lichessMissing,
  gameId,
  line = null,
  onSessionFailure,
}: {
  connectionState: AccountAccess
  lichessMissing: boolean
  /** A saved game to reopen, or null for a new game. */
  gameId: number | null
  /** A line to open on the board, or null. */
  line?: BoardLine | null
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

  const lineQuery = useQuery({
    queryKey: ['explorer', 'line', line === null ? null : boardLineHref(line)],
    queryFn: line === null || !connected ? skipToken : ({ signal }) => fetchLine(line.from, line.moves, signal),
  })
  const lineLost = useReadFailure(lineQuery, lineSessionFailure, onSessionFailure, ignoreFailure)
  // Once it is on the board, a later read that fails must not take the board and its game away.
  const lineView = queryView(lineQuery, lineLost === true, { keepDataOnError: true })

  if (connectionState !== 'connected') return <AccountPending access={connectionState} />
  if (loadState === 'loading' || (line !== null && lineView.kind === 'loading')) {
    return (
      <section className={styles.panel} aria-live="polite">
        <p className={styles.eyebrow}>Explorer</p>
        <h2>{line === null ? 'Loading the game…' : 'Loading the moves…'}</h2>
      </section>
    )
  }
  if (line !== null && lineView.kind === 'error') {
    return (
      <section className={styles.panel}>
        <p className={styles.eyebrow}>Explorer</p>
        <h2>These moves could not be opened</h2>
        <p>The link may hold a move that is not legal. If the app has stopped, start it and try again.</p>
        <Link className={styles.secondaryLink} to={routePath(EXPLORER)}>Start from the beginning</Link>
      </section>
    )
  }
  if (loadState === 'missing' || loadState === 'failed') {
    return (
      <section className={styles.panel}>
        <p className={styles.eyebrow}>Explorer</p>
        <h2>{loadState === 'missing' ? 'That game is not available' : 'The game could not be loaded'}</h2>
        <p>{loadState === 'missing' ? 'It may have been deleted, or it was never saved.' : 'Nothing has changed; try again later.'}</p>
        <Link className={styles.secondaryLink} to={routePath(EXPLORER)}>Return to the Explorer</Link>
      </section>
    )
  }
  return (
    <GuidedBoard
      key={saved?.id ?? 'new'}
      initialGame={saved}
      initialLine={line !== null && lineView.kind === 'ready' ? lineView.data : null}
      lichessMissing={lichessMissing}
      onSessionFailure={onSessionFailure}
    />
  )
}

/** The longest line an address and the server take. */
const MAX_LINE_MOVES = 200

function otherSide(side: 'white' | 'black') {
  return side === 'white' ? 'black' : 'white'
}

/** Hands a lost session to the shell; true when the error was one. */
function lineSessionFailure(error: unknown, onSessionFailure: SessionFailure) {
  if (!(error instanceof ExplorerRequestError)) return false
  const { kind } = error.failure
  if (kind !== 'not_connected' && kind !== 'session_unavailable') return false
  onSessionFailure(kind)
  return true
}

/**
 * The Explorer on one screen (owner request, 2026-12-09), named Practice positions until
 * 2026-12-28: a board ready to play from the starting position, as tall as the window. To its right, the evaluation bar, then the moves with
 * Stockfish's verdict on the last one, and at the foot the board's buttons; to its left, the most
 * played moves (owner requests, 2026-12-27); the owner's games under it. The switches are in the
 * settings box: with Autoreplay off the owner moves both sides, and Stockfish judges moves only
 * with its verdicts on (docs/specs/explorer.md, "The switches"). A game begins with the first move
 * made. Flipping the board hands the owner the other side, before or during a game. An address with
 * a line opens the board after its moves, which can be gone back into and replaced.
 */
function GuidedBoard({
  initialGame,
  initialLine,
  lichessMissing,
  onSessionFailure,
}: {
  initialGame: Game | null
  initialLine: Line | null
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
  const { verdicts, reply, setReply, rating, setRating, limits, rangeError } = replySettings
  const {
    game, update, side, chosen, review, preview, line, index, setIndex, plies, tooLate, fen, orientation, turn, canStart,
    busy, message, setMessage, replyError, boardKey, bothSides, repliesOver,
    play, playFrom, judge, askReply, beginForOpponent, beginLine, openLine, flip, reset, choose,
  } = useGuidedPlay({ initialGame, initialLine, settings: replySettings, loadSaved, onSessionFailure })
  const { startGames, starring, toggleFavorite, retryStartGames } = useStartGames(onSessionFailure, setMessage)
  const { chapter, shown: chapterShown, setShown: setChapterShown, flipped, flip: flipChapter, open: openChapter, cancel: cancelChapter, close: closeChapter } =
    useChapterOnBoard(onSessionFailure, setMessage)
  // While a note is written, the board keeps the position it is about.
  const [noteEditing, setNoteEditing] = useState(false)
  const [goingOn, setGoingOn] = useState(false)
  const readingRef = useRef<HTMLElement>(null)
  // Hidden until asked for (owner request, 2026-12-09); one box at a time.
  const [openBox, setOpenBox] = useState<'settings' | 'save' | null>(null)
  // The place at the bottom right of the board that holds the board's buttons.
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null)
  const settingsId = useId()
  const saveId = useId()
  // A setting that needs fixing is never hidden.
  const settingsOpen = openBox === 'settings' || rangeError !== null
  const saveOpen = openBox === 'save' && !settingsOpen

  // An earlier position of the game, looked at with the arrows; any change of the game returns to
  // its last position.
  const [lookedAt, setLookedAt] = useState<{ game: string; shown: number } | null>(null)
  const gameKey = game === null ? '' : `${game.id} ${game.moves.length} ${game.fen}`
  const played = game?.moves ?? plies
  const shown = game === null ? index : lookedAt?.game === gameKey ? lookedAt.shown : played.length
  const show = (next: number) => {
    const within = Math.min(Math.max(next, 0), played.length)
    if (game === null) setIndex(within)
    else setLookedAt({ game: gameKey, shown: within })
  }
  const earlier = game !== null && shown < game.moves.length
  // The saved game, as it stands now, whose later moves the owner agreed to replace.
  const [mayReplace, setMayReplace] = useState<string | null>(null)
  const branches = game !== null && earlier && canPlayFrom(game, shown, mayReplace === gameKey)
  // The move Stockfish judges: the owner's last one, or either side's when the owner moves both.
  const judged = game === null ? null : bothSides ? lastMove(game, shown) : lastOwnerMove(game, shown)
  const { verdictError, retryVerdict } = useMoveVerdict({ game, move: judged, on: verdicts, earlier, busy: busy !== null, judge })
  // The last move's review names the better move, so it is hidden while the owner moves again where
  // a move was taken back. It goes when the owner plays their next move.
  const showReview = verdicts && game !== null && judged !== null && busy !== 'move'
    && (earlier || !(turn === 'owner' && game.retriedHere.length > 0))
  const boardPlayable = busy === null && chapter === null && !noteEditing && (game === null
    ? canStart && (turn === 'owner' || bothSides)
    : earlier ? branches || turn === 'over' : turn === 'over' || turn === 'owner' || bothSides)
  const locked = earlier && busy === null && !noteEditing && !boardPlayable
  const asksToReplace = game !== null && earlier && busy === null && !branches && canPlayFrom(game, shown, true)
  const hint = asksToReplace ? 'This game is saved. Playing on from here replaces its later moves.'
    : locked ? 'Go to a later move to play on.'
    : earlier && busy === null ? 'An earlier position. Play a move here to go on from it.'
    : boardHint({ game, turn, bothSides, busy, chosen, review, tooLate })
  // Whose turn it is shows on the board, so only what the board does not show is written out.
  const hintShows = busy === 'move' || busy === 'verdict' || busy === 'starting' || tooLate || locked || asksToReplace
  const evaluation = chapter !== null || !verdicts || judged === null ? null : evaluationAfter(judged)
  const startFen = game?.startFen ?? preview?.start ?? START_FEN
  const opening = openingAt(game?.openings ?? preview?.openings ?? [], shown)
  const ucis = game?.moves.map((move) => move.move) ?? plies.map((move) => move.uci)
  // What the board shows: the game, or a study chapter in front of it.
  const onBoard = chapter !== null
    ? {
        start: chapter.start, moves: chapter.moves, ucis: chapter.moves.map((move) => move.uci), shown: chapterShown,
        fen: chapterShown === 0 ? chapter.start : chapter.moves[chapterShown - 1].fen,
        orientation: flipped ? otherSide(orientation) : orientation,
        show: (next: number) => setChapterShown(Math.min(Math.max(next, 0), chapter.moves.length)),
      }
    : {
        start: startFen, moves: played, ucis, shown, show, orientation,
        fen: game === null || !earlier ? fen : positionBefore(game, shown),
      }
  const step = (next: number) => {
    if (!noteEditing) onBoard.show(next)
  }
  const navigation = {
    atStart: noteEditing || onBoard.shown === 0,
    atEnd: noteEditing || onBoard.shown >= onBoard.moves.length,
    onStep: (to: StepTo) => step(to === 'start' ? 0 : to === 'back' ? onBoard.shown - 1
      : to === 'forward' ? onBoard.shown + 1 : onBoard.moves.length),
  }
  /** Leaves the chapter for a new game that begins at its position on the board. */
  const goOnFromChapter = async () => {
    setGoingOn(true)
    setMessage(null)
    try {
      // The server plays the moves again, which also names their openings.
      const next = await fetchLine(onBoard.start === START_FEN ? null : onBoard.start, onBoard.ucis.slice(0, onBoard.shown))
      openLine(next, onBoard.orientation)
      closeChapter()
    } catch (error: unknown) {
      if (!lineSessionFailure(error, onSessionFailure)) setMessage('The board could not go on from here. Try again.')
    } finally {
      setGoingOn(false)
    }
  }
  /** Plays a move at the position on the board, from the board or from the list. */
  const playShown = (move: string) => {
    if (game !== null && branches) {
      // The move already played here steps on to it, and to the reply that followed.
      const next = game.moves[shown]
      if (move !== next.move) void playFrom(shown, move, mayReplace === gameKey)
      else show(next.byOwner && !bothSides && game.moves[shown + 1]?.byOwner === false ? shown + 2 : shown + 1)
    } else if (turn !== 'over') void play(move)
  }

  const chooseGame = (entry: Parameters<typeof choose>[0]) => {
    closeChapter()
    choose(entry)
  }
  const reading = (
    <PositionReading
      ref={readingRef}
      fen={onBoard.fen}
      moves={onBoard.start === START_FEN && onBoard.shown <= MAX_LINE_MOVES ? onBoard.ucis.slice(0, onBoard.shown) : null}
      studies={replySettings.studies}
      givesAway={replySettings.autoreplay && chapter === null}
      steppable={!noteEditing && !goingOn}
      locked={busy !== null || goingOn}
      onOpenChapter={(match, chapterLine, ply) => void openChapter(match, chapterLine, ply)}
      onEditingChange={(editing) => {
        // A chapter still on its way would take the board from the note.
        if (editing) cancelChapter()
        setNoteEditing(editing)
      }}
      onSessionFailure={onSessionFailure}
    />
  )

  return (
    <div className={styles.page}>
      <Link className={styles.cornerLink} to="/training/thinking" title="Back to Practice dashboard" aria-label="Back to Practice dashboard">
        <BoardIcon name="back" />
      </Link>
      {/* The page title names the mode; a hidden second-level heading keeps the headings in order. */}
      <h2 className={styles.visuallyHidden}>The board</h2>
      <div className={styles.playArea} data-title-beside>
        <div className={styles.board} data-active-board>
          <div className={styles.boardRow}>
            <div
              className={styles.boardFocus}
              role="group"
              aria-label={played.length === 0 ? 'The board' : 'Board navigation. Use the arrow keys, Home, and End to move through your game.'}
              onKeyDown={(event) => {
                const step = boardStepForKey(event.key)
                if (step === null || event.altKey || event.ctrlKey || event.metaKey) return
                event.preventDefault()
                navigation.onStep(step)
              }}
            >
              <InteractiveChessBoard
                key={chapter === null ? boardKey : 'chapter'}
                fen={onBoard.fen}
                orientation={onBoard.orientation}
                label={chapter === null ? `Explorer: you play ${orientation}. ${hint}` : `Study chapter: ${chapter.name}`}
                disabled={!boardPlayable}
                solution={null}
                initialLastMove={onBoard.shown === 0 ? null : onBoard.ucis[onBoard.shown - 1]}
                navigation={navigation}
                wheelSteps
                controlsHost={controlsHost}
                actions={(
                  <>
                    <button className={styles.iconButton} type="button" title="Starting position" aria-label="Starting position" disabled={busy !== null || chapter !== null || noteEditing} onClick={() => { setOpenBox(null); reset() }}>
                      <BoardIcon name="restart" />
                    </button>
                    <button className={styles.iconButton} type="button" title="Flip board" aria-label="Flip board" disabled={chapter === null && (busy !== null || noteEditing)} onClick={() => chapter === null ? void flip() : flipChapter()}>
                      <BoardIcon name="flip" />
                    </button>
                    <button
                      className={styles.iconButton}
                      type="button"
                      title="Save"
                      aria-label="Save"
                      aria-haspopup="dialog"
                      aria-expanded={saveOpen}
                      aria-controls={saveOpen ? saveId : undefined}
                      disabled={(game === null && played.length === 0) || chapter !== null || noteEditing}
                      onClick={() => setOpenBox(saveOpen ? null : 'save')}
                    >
                      <BoardIcon name="save" />
                    </button>
                    <button
                      className={styles.iconButton}
                      type="button"
                      title="Settings"
                      aria-label="Settings"
                      aria-haspopup="dialog"
                      aria-expanded={settingsOpen}
                      aria-controls={settingsOpen ? settingsId : undefined}
                      disabled={noteEditing}
                      onClick={() => setOpenBox(openBox === 'settings' ? null : 'settings')}
                    >
                      <BoardIcon name="settings" />
                    </button>
                  </>
                )}
                onMove={(move) => {
                  playShown(move)
                  return true
                }}
              />
            </div>
            {evaluation !== null && <EvaluationBar evaluation={evaluation} orientation={orientation} />}
          </div>
        </div>
        {/* Right of the board: the moves with Stockfish's comment, and the board's buttons at its foot. */}
        <div className={styles.sideBox} data-area="right">
          <div className={styles.sideBoxInner}>
            <MovesBox
              startFen={onBoard.start}
              title={chapter === null ? undefined : `${chapter.name} (${chapter.study.name})`}
              opening={opening}
              moves={onBoard.moves}
              shown={onBoard.shown}
              onShow={step}
            >
              {chapter !== null ? (
                <ChapterComment
                  chapter={chapter}
                  shown={chapterShown}
                  unsaved={game !== null && !game.saved && game.moves.length > 0}
                  disabled={goingOn || noteEditing}
                  busy={busy !== null}
                  message={message}
                  onBack={() => {
                    closeChapter()
                    setMessage(null)
                    readingRef.current?.focus()
                  }}
                  onGoOn={() => void goOnFromChapter()}
                />
              ) : <div className={`${styles.panel} ${styles.compact} ${styles.comment}`}>
              <p className={hintShows ? undefined : styles.visuallyHidden} aria-live="polite">{hint}</p>
              {asksToReplace && (
                <button className={styles.secondaryButton} type="button" onClick={() => setMayReplace(gameKey)}>Play on from here</button>
              )}
              {message !== null && <p className={styles.error} role="alert">{message}</p>}
              {verdictError !== null && verdictError !== '' && (
                <div>
                  <p className={styles.error} role="alert">{verdictError}</p>
                  <button className={styles.textButton} type="button" onClick={retryVerdict}>Judge the move again</button>
                </div>
              )}
              {game === null && turn === 'opponent' && !bothSides && (
                <button className={styles.primaryButton} type="button" disabled={!canStart} onClick={() => void beginForOpponent(side)}>
                  Let your opponent move
                </button>
              )}
              {!earlier && busy !== 'move' && (
                <GameStatus
                  game={game}
                  turn={turn}
                  chosen={game === null ? chosen : null}
                  review={review}
                  index={index}
                  onChooseAnother={reset}
                />
              )}
              {showReview && game !== null && judged !== null && (
                <LastMoveReview game={game} move={judged} bothSides={bothSides} />
              )}
              </div>}
            </MovesBox>
            {reading}
            <div className={styles.boardControls}>
              {settingsOpen && (
                <ReplySettingsBox
                  id={settingsId}
                  switches={replySettings}
                  reply={reply}
                  rating={rating}
                  rangeError={rangeError}
                  limits={limits}
                  lichessMissing={lichessMissing}
                  within={controlsHost?.parentElement ?? null}
                  onReply={setReply}
                  onRating={setRating}
                  onClose={() => setOpenBox(null)}
                />
              )}
              {saveOpen && (
                <SaveBox
                  id={saveId}
                  within={controlsHost?.parentElement ?? null}
                  game={game}
                  onStart={line === null || line.moves.length === 0 ? null : beginLine}
                  line={startFen === START_FEN ? ucis.slice(0, shown) : null}
                  onClose={() => setOpenBox(null)}
                  // Saving or stopping a saved game changes how many saved games are linked below.
                  onGame={(next) => {
                    update(next)
                    if (next.saved) void loadSaved()
                  }}
                  onSessionFailure={onSessionFailure}
                />
              )}
              <div ref={setControlsHost} />
            </div>
          </div>
        </div>
        {/* Left of the board: the most played moves. */}
        <div className={styles.sideBox} data-area="left">
          <div className={styles.sideBoxInner}>
            <RepliesPanel
              fen={onBoard.fen}
              played={onBoard.ucis[onBoard.shown] ?? null}
              asking={busy === 'reply' && !bothSides}
              repliesOver={repliesOver}
              lichessMissing={lichessMissing}
              error={replyError}
              onChoose={boardPlayable && (branches || turn !== 'over') ? playShown : null}
              onAskAgain={() => {
                if (game !== null) void askReply(game)
              }}
            />
          </div>
        </div>
      </div>
      {/* Another game or note would take the board from the note being written. */}
      <div className={styles.under} inert={noteEditing}>
      {typeof startGames === 'object' && (startGames.recent.length > 0 || startGames.favorites.length > 0) && (
        <>
          <StartGameGrid
            title="Your last 10 analyzed games"
            empty="No analyzed games yet. Open a game under Games and choose Analyze to see it here."
            games={startGames.recent}
            chosen={game === null ? chosen : null}
            onChoose={chooseGame}
            starring={starring}
            onFavorite={(entry) => void toggleFavorite(entry)}
          />
          <StartGameGrid
            title="Favorites"
            empty="No favorites yet. Star a game here or under Games to keep it here."
            games={startGames.favorites}
            chosen={game === null ? chosen : null}
            onChoose={chooseGame}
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
      <YourNotes hrefAt={(at) => routePath(boardLineHref({ from: at, moves: [] }))} onSessionFailure={onSessionFailure} />
      <Link className={styles.backLink} to={routePath(PRACTICE_GAMES)}>
        {savedGames === null || savedGames.games.length === 0 ? 'Saved games are kept in Games, under Practice Games'
          : `Open your saved games in Games, under Practice Games (${savedGames.games.length})`}
      </Link>
      </div>
    </div>
  )
}

const ICONS = {
  back: 'M19 12H5M12 5l-7 7 7 7',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  restart: 'M4 4v5h5M4.6 9A8 8 0 1 1 4 13.5',
  flip: 'M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4',
  save: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  settings: 'M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M12 5.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1',
}

/** The pictures on the way back and the board's buttons, which name themselves. */
export function BoardIcon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  )
}
