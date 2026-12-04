import { useCallback, useEffect, useRef, useState } from 'react'
import { ChessBoard, type BoardOrientation } from './ChessBoard'
import { moveLabel, NotePanel } from './Openings'
import { StudiesAtPosition, WikibooksPanel } from './OpeningStudySources'
import { engineFailureText, failureText, numberedLabel } from './studyText'
import { VariationPuzzlePlayer, VariationPuzzlesPanel } from './VariationPuzzles'
import { guidedGameStartHref } from './guidedGameRoute'
import { Playthrough } from './Playthrough'
import styles from './Openings.module.css'
import studyStyles from './OpeningStudy.module.css'
import {
  explorerHref,
  fetchChapter,
  fetchEngineLine,
  fetchMastersGame,
  fetchVariation,
  scoreText,
  START_FEN,
  StudyRequestError,
  type EngineLine,
  type StudyRoute,
  type GameSummary,
  type MastersGame,
  type Player,
  type StudyChapter,
  type StudyFailure,
  type StudyMatch,
  type StudyMove,
  type Variation,
} from './openingExplorer'

type SessionFailure = 'not_connected' | 'session_unavailable'

type Load<T> =
  | { kind: 'loading' }
  | { kind: 'ready'; data: T }
  | { kind: 'failed'; failure: StudyFailure }

/** What the board steps through: the main line, one Masters game, or one study chapter. */
type Shown = { kind: 'main' } | { kind: 'game'; summary: GameSummary } | { kind: 'chapter'; match: StudyMatch }

/**
 * "Study this variation": the variation's main line from Lichess Masters, Stockfish's moves after
 * theory ends, the Masters games that reached the position, and the owner's note at each position.
 */
export function OpeningStudy({ route, onSessionFailure }: {
  route: StudyRoute
  onSessionFailure: (failure: SessionFailure) => void
}) {
  return route.puzzles === null
    ? <StudyPage route={route} onSessionFailure={onSessionFailure} />
    : <VariationPuzzlePlayer route={route} onSessionFailure={onSessionFailure} />
}

function StudyPage({ route, onSessionFailure }: {
  route: StudyRoute
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [variation, setVariation] = useState<Load<Variation>>({ kind: 'loading' })
  const [engine, setEngine] = useState<Load<EngineLine> | null>(null)
  const [game, setGame] = useState<Load<MastersGame> | null>(null)
  const [chapter, setChapter] = useState<Load<StudyChapter> | null>(null)
  const [shown, setShown] = useState<Shown>({ kind: 'main' })
  const [cursor, setCursor] = useState(route.moves.length)
  const [orientation, setOrientation] = useState<BoardOrientation>('white')
  const [noteEditing, setNoteEditing] = useState(false)
  const [retry, setRetry] = useState(0)
  const [engineRetry, setEngineRetry] = useState(0)
  /** The playthrough in progress: its start position and the side the owner plays. */
  const [playing, setPlaying] = useState<{ fen: string; side: BoardOrientation } | null>(null)
  const playButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef(false)
  useEffect(() => {
    if (playing === null && returnFocus.current) {
      returnFocus.current = false
      playButton.current?.focus()
    }
  }, [playing])
  const gamesHeading = useRef<HTMLHeadingElement>(null)
  /** The game or chapter request in flight; a newer choice or leaving the page cancels it. */
  const sideRequest = useRef<AbortController | null>(null)
  useEffect(() => () => sideRequest.current?.abort(), [])

  /** Hands a lost session to the app; returns any other failure, or null for a cancelled request. */
  const failed = useCallback((error: unknown): StudyFailure | null => {
    if (error instanceof DOMException && error.name === 'AbortError') return null
    const failure: StudyFailure = error instanceof StudyRequestError ? error.failure : { kind: 'unavailable' }
    if (failure.kind === 'not_connected' || failure.kind === 'session_unavailable') {
      onSessionFailure(failure.kind)
      return null
    }
    return failure
  }, [onSessionFailure])

  useEffect(() => {
    const controller = new AbortController()
    setVariation({ kind: 'loading' })
    fetchVariation(route, controller.signal).then((data) => {
      setVariation({ kind: 'ready', data })
      setCursor(data.variation.length)
    }, (error: unknown) => {
      const failure = failed(error)
      if (failure !== null) setVariation({ kind: 'failed', failure })
    })
    return () => controller.abort()
  }, [route, retry, failed])

  const data = variation.kind === 'ready' ? variation.data : null
  const theoryEnd = data === null || data.ending !== 'left_theory'
    ? null
    : data.mainLine.at(-1)?.fen ?? data.fen

  useEffect(() => {
    if (theoryEnd === null) {
      setEngine(null)
      return
    }
    const controller = new AbortController()
    setEngine({ kind: 'loading' })
    fetchEngineLine(theoryEnd, controller.signal).then((line) => setEngine({ kind: 'ready', data: line }), (error: unknown) => {
      const failure = failed(error)
      if (failure !== null) setEngine({ kind: 'failed', failure })
    })
    return () => controller.abort()
  }, [theoryEnd, engineRetry, failed])

  const openGame = (summary: GameSummary) => {
    sideRequest.current?.abort()
    const controller = new AbortController()
    sideRequest.current = controller
    setShown({ kind: 'game', summary })
    setGame({ kind: 'loading' })
    fetchMastersGame(summary.id, controller.signal).then((loaded) => {
      if (controller.signal.aborted) return
      setGame({ kind: 'ready', data: loaded })
      setCursor(reachIndex(loaded.moves, data?.fen ?? null))
    }, (error: unknown) => {
      if (controller.signal.aborted) return
      const failure = failed(error)
      if (failure !== null) setGame({ kind: 'failed', failure })
    })
  }

  const openChapter = (match: StudyMatch) => {
    sideRequest.current?.abort()
    const controller = new AbortController()
    sideRequest.current = controller
    setShown({ kind: 'chapter', match })
    setChapter({ kind: 'loading' })
    fetchChapter(match.study.id, match.chapterIndex, controller.signal).then((loaded) => {
      if (controller.signal.aborted) return
      setChapter({ kind: 'ready', data: loaded })
      setCursor(Math.min(match.ply, loaded.moves.length))
    }, (error: unknown) => {
      if (controller.signal.aborted) return
      const failure = failed(error)
      if (failure !== null) setChapter({ kind: 'failed', failure })
    })
  }

  const showMain = () => {
    sideRequest.current?.abort()
    setShown({ kind: 'main' })
    setGame(null)
    setChapter(null)
    setCursor(data?.variation.length ?? 0)
    gamesHeading.current?.focus()
  }

  const mainMoves: StudyMove[] = data === null ? [] : [
    ...data.variation,
    ...data.mainLine,
    ...(engine?.kind === 'ready' ? engine.data.moves : []),
  ]
  const gameData = shown.kind === 'game' && game?.kind === 'ready' ? game.data : null
  const chapterData = shown.kind === 'chapter' && chapter?.kind === 'ready' ? chapter.data : null
  const moves: StudyMove[] = shown.kind === 'main' ? mainMoves
    : shown.kind === 'game' ? gameData?.moves ?? [] : chapterData?.moves ?? []
  const start = shown.kind === 'main' ? data?.start ?? null
    : shown.kind === 'game' ? (gameData === null ? null : START_FEN) : chapterData?.start ?? null
  const position = Math.min(cursor, moves.length)
  const fen = start === null ? null : position === 0 ? start : moves[position - 1].fen
  const toMove = fen === null ? null : fen.split(' ')[1] === 'w' ? 'White' : 'Black'
  const steppable = fen !== null && !noteEditing
  const whiteFirst = (start ?? START_FEN).split(' ')[1] === 'w'
  const firstMove = Number((start ?? START_FEN).split(' ')[5]) || 1
  const currentMove = position === 0 ? null : moves[position - 1]

  const boardLabel = fen === null ? '' : [
    `Study board, ${shownTitle(shown)}`,
    currentMove === null ? 'start position' : `after ${numberedLabel(position - 1, currentMove.san, whiteFirst, firstMove)}`,
    `${toMove} to move`,
  ].join(': ')

  return <div className={styles.explorer}>
    <a className={styles.backLink} href={explorerHref(route)}>Back to the explorer</a>
    <section className={styles.intro} aria-labelledby="study-title">
      <p className={styles.eyebrow}>Study this variation</p>
      <h2 id="study-title">{data?.opening?.name ?? 'This variation'}</h2>
      {data !== null && <p>
        {data.opening !== null && <span className={styles.technical}>{data.opening.eco} </span>}
        {data.variation.length === 0 ? 'Starting position.' : <span className={styles.technical}>{movesText(data.variation, whiteFirst, firstMove)}</span>}
        {' '}{data.positionGames.toLocaleString('en-US')} Masters {data.positionGames === 1 ? 'game reached' : 'games reached'} this position.
      </p>}
      {variation.kind === 'loading' && <p role="status">Following the most played Masters moves…</p>}
      {variation.kind === 'failed' && <div className={styles.notice} role="alert">
        <p>{failureText(variation.failure, 'The variation could not be studied.')}</p>
        <button type="button" onClick={() => setRetry(retry + 1)}>Try again</button>
      </div>}
    </section>
    {data !== null && playing !== null && <Playthrough
      startFen={playing.fen}
      ownerSide={playing.side}
      title={data.opening?.name ?? null}
      onExit={() => {
        returnFocus.current = true
        setPlaying(null)
      }}
      onSessionFailure={onSessionFailure}
    />}
    {data !== null && playing === null && <div className={styles.workspace}>
      <div className={styles.boardColumn} data-active-board>
        {fen !== null
          ? <ChessBoard fen={fen} orientation={orientation} label={boardLabel} highlight={currentMove?.uci ?? null} arrow={null} />
          : <p role="status">Loading the game…</p>}
        <div className={styles.boardControls} role="group" aria-label="Move through the moves">
          <button type="button" onClick={() => setCursor(0)} disabled={!steppable || position === 0}>Start</button>
          <button type="button" onClick={() => setCursor(position - 1)} disabled={!steppable || position === 0}>Back</button>
          <button type="button" onClick={() => setCursor(position + 1)} disabled={!steppable || position >= moves.length}>Forward</button>
          <button type="button" onClick={() => setCursor(moves.length)} disabled={!steppable || position >= moves.length}>End</button>
          <button type="button" onClick={() => setOrientation(orientation === 'white' ? 'black' : 'white')}>Flip Board</button>
          <button ref={playButton} type="button" className={studyStyles.playButton} disabled={fen === null || noteEditing}
            onClick={() => fen !== null && setPlaying({ fen, side: orientation })}>
            Play from here as {orientation === 'white' ? 'White' : 'Black'}
          </button>
          {start !== null && !noteEditing && (
            <a className={studyStyles.guidedGameLink} href={guidedGameStartHref({
              position: { from: start === START_FEN ? null : start, moves: moves.slice(0, position).map((move) => move.uci) },
              side: orientation,
            })}>
              Play on in Guided Game
            </a>
          )}
        </div>
        <p className={styles.muted}>
          {`Showing ${shown.kind === 'main' ? 'the main line' : shownTitle(shown)}.`}
          {' '}{orientation === 'white' ? 'White' : 'Black'} at the bottom.{toMove !== null && ` ${toMove} to move.`}
        </p>
        {noteEditing && <p className={styles.muted} role="status">Save or cancel the note to move to another position.</p>}
      </div>
      <div className={styles.sideColumn}>
        {shown.kind === 'main'
          ? <MainLinePanel
            data={data}
            engine={engine}
            cursor={position}
            disabled={!steppable}
            whiteFirst={whiteFirst}
            firstMove={firstMove}
            onSelect={setCursor}
            onRetry={() => setRetry(retry + 1)}
            onEngineRetry={() => setEngineRetry(engineRetry + 1)}
          />
          : shown.kind === 'chapter'
            ? <ChapterPanel
              match={shown.match}
              chapter={chapter}
              cursor={position}
              disabled={!steppable}
              onSelect={setCursor}
              onRetry={() => openChapter(shown.match)}
              onBack={showMain}
              backDisabled={noteEditing}
            />
            : <GamePanel
            summary={shown.summary}
            game={game}
            cursor={position}
            disabled={!steppable}
            onSelect={setCursor}
            onRetry={() => openGame(shown.summary)}
            onBack={showMain}
            backDisabled={noteEditing}
          />}
        <StudiesAtPosition fen={fen} disabled={noteEditing} onOpenChapter={openChapter} onSessionFailure={onSessionFailure} />
        <section className={styles.panel} aria-labelledby="study-games-title">
          <h2 id="study-games-title" ref={gamesHeading} tabIndex={-1}>Masters games</h2>
          {data.games.length === 0
            ? <p className={styles.muted}>No Masters game reached this position.</p>
            : <>
              <p className={styles.muted}>Games of titled players over the board that reached this position. Choose one to step through its moves; it is downloaded from Lichess once and saved.</p>
              <ul className={styles.gameList}>
                {data.games.map((summary) => <li key={summary.id} className={studyStyles.gameRow}>
                  <button
                    type="button"
                    className={studyStyles.gameButton}
                    aria-pressed={shown.kind === 'game' && shown.summary.id === summary.id}
                    disabled={noteEditing}
                    onClick={() => openGame(summary)}
                  >
                    {player(summary.white)} – {player(summary.black)}
                  </button>
                  <span className={styles.technical}>{resultText(summary.winner)}</span>
                  {summary.year !== null && <span className={styles.muted}>{summary.year}</span>}
                </li>)}
              </ul>
            </>}
        </section>
        <VariationPuzzlesPanel route={route} onSessionFailure={onSessionFailure} />
        <WikibooksPanel route={route} onSessionFailure={onSessionFailure} />
        <NotePanel fen={fen} onEditingChange={setNoteEditing} onSessionFailure={onSessionFailure} />
      </div>
    </div>}
  </div>
}

function MainLinePanel({ data, engine, cursor, disabled, whiteFirst, firstMove, onSelect, onRetry, onEngineRetry }: {
  data: Variation
  engine: Load<EngineLine> | null
  cursor: number
  disabled: boolean
  whiteFirst: boolean
  firstMove: number
  onSelect: (index: number) => void
  onRetry: () => void
  onEngineRetry: () => void
}) {
  const offset = data.variation.length
  const engineOffset = offset + data.mainLine.length
  return <section className={styles.panel} aria-labelledby="main-line-title">
    <h2 id="main-line-title">Main line</h2>
    {data.stale && <p className={styles.notice} role="status">Lichess could not be reached for every position, so some moves come from saved answers.</p>}
    {data.variation.length > 0 && <>
      <h3>The variation</h3>
      <MoveButtons moves={data.variation} from={0} cursor={cursor} disabled={disabled} whiteFirst={whiteFirst} firstMove={firstMove} onSelect={onSelect} />
    </>}
    <h3>Most played Masters moves</h3>
    {data.mainLine.length === 0
      ? <p className={studyStyles.endNote}>No Masters move from here was played in at least 2 games: theory ends at this position.</p>
      : <MoveButtons moves={data.mainLine} from={offset} cursor={cursor} disabled={disabled} whiteFirst={whiteFirst} firstMove={firstMove} onSelect={onSelect}
        detail={(index) => {
          const games = data.mainLine[index].games
          return `${games.toLocaleString('en-US')} ${games === 1 ? 'game' : 'games'}`
        }} />}
    {data.ending === 'left_theory' && data.mainLine.length > 0 && <p className={studyStyles.endNote}>Theory ends here: no Masters move from this position was played in at least 2 games.</p>}
    {data.ending === 'repetition' && <p className={studyStyles.endNote}>Theory ends here: the main line repeats a position, as Masters games do when they are drawn by repetition.</p>}
    {data.ending === 'ply_limit' && <p className={styles.muted}>The main line is shown for its first 100 moves; theory continues.</p>}
    {data.ending === 'interrupted' && <div className={styles.notice} role="alert">
      <p>Lichess stopped answering, so the main line ends early.</p>
      <button type="button" onClick={onRetry}>Try again</button>
    </div>}
    {engine !== null && <>
      <h3>Stockfish continues</h3>
      {engine.kind === 'loading' && <p role="status">Stockfish is looking at the position where theory ends…</p>}
      {engine.kind === 'failed' && <div className={styles.notice} role="alert">
        <p>{engineFailureText(engine.failure)}</p>
        <button type="button" onClick={onEngineRetry}>Try again</button>
      </div>}
      {engine.kind === 'ready' && <>
        <p className={styles.muted}>Stockfish's best line after theory, scored from White's side: <span className={styles.technical}>{scoreText(engine.data)}</span>.</p>
        <MoveButtons moves={engine.data.moves} from={engineOffset} cursor={cursor} disabled={disabled} whiteFirst={whiteFirst} firstMove={firstMove} onSelect={onSelect} />
      </>}
    </>}
  </section>
}

function ChapterPanel({ match, chapter, cursor, disabled, onSelect, onRetry, onBack, backDisabled }: {
  match: StudyMatch
  chapter: Load<StudyChapter> | null
  cursor: number
  disabled: boolean
  onSelect: (index: number) => void
  onRetry: () => void
  onBack: () => void
  backDisabled: boolean
}) {
  const data = chapter?.kind === 'ready' ? chapter.data : null
  const comment = data === null ? null : cursor === 0 ? data.intro : data.moves[cursor - 1]?.comment ?? null
  const whiteFirst = (data?.start ?? START_FEN).split(' ')[1] === 'w'
  const firstMove = Number((data?.start ?? START_FEN).split(' ')[5]) || 1
  return <section className={styles.panel} aria-labelledby="chapter-title">
    <h2 id="chapter-title">{match.chapterName}</h2>
    <p className={styles.muted}>
      From <a href={match.chapterUrl} target="_blank" rel="noreferrer">{match.study.name}</a>
      {match.study.author === null ? '' : ` by ${match.study.author}`} on Lichess.
    </p>
    <button type="button" className={studyStyles.backButton} onClick={onBack} disabled={backDisabled}>Back to the main line</button>
    {chapter?.kind === 'loading' && <p role="status">Opening the chapter…</p>}
    {chapter?.kind === 'failed' && <div className={styles.notice} role="alert">
      <p>{chapter.failure.kind === 'study_not_found' ? 'This study is no longer saved.' : 'The chapter could not be opened.'}</p>
      <button type="button" onClick={onRetry} disabled={backDisabled}>Try again</button>
    </div>}
    {data !== null && <>
      {data.moves.length === 0
        ? <p className={styles.muted}>This chapter has no moves.</p>
        : <MoveButtons moves={data.moves} from={0} cursor={cursor} disabled={disabled} whiteFirst={whiteFirst} firstMove={firstMove} onSelect={onSelect} />}
      <div aria-live="polite">
        {comment !== null && <p className={studyStyles.chapterComment}>{comment}</p>}
      </div>
    </>}
  </section>
}

function GamePanel({ summary, game, cursor, disabled, onSelect, onRetry, onBack, backDisabled }: {
  summary: GameSummary
  game: Load<MastersGame> | null
  cursor: number
  disabled: boolean
  onSelect: (index: number) => void
  onRetry: () => void
  onBack: () => void
  backDisabled: boolean
}) {
  const data = game?.kind === 'ready' ? game.data : null
  return <section className={styles.panel} aria-labelledby="game-title">
    <h2 id="game-title">{gameTitle(summary)}</h2>
    <button type="button" className={studyStyles.backButton} onClick={onBack} disabled={backDisabled}>Back to the main line</button>
    {game?.kind === 'loading' && <p role="status">Downloading the game from Lichess…</p>}
    {game?.kind === 'failed' && <div className={styles.notice} role="alert">
      <p>{failureText(game.failure, 'The game could not be loaded.')}</p>
      <button type="button" onClick={onRetry}>Try again</button>
    </div>}
    {data !== null && <>
      <p className={styles.muted}>
        {[data.event, data.year, resultText(data.result === '1-0' ? 'white' : data.result === '0-1' ? 'black' : null)]
          .filter((part) => part !== null).join(' · ')}
      </p>
      <MoveButtons moves={data.moves} from={0} cursor={cursor} disabled={disabled} whiteFirst firstMove={1} onSelect={onSelect} />
      {data.totalPlies > data.moves.length && <p className={styles.muted}>The first {data.moves.length / 2} moves of {Math.ceil(data.totalPlies / 2)} are shown.</p>}
    </>}
  </section>
}

function MoveButtons({ moves, from, cursor, disabled, whiteFirst, firstMove, onSelect, detail }: {
  moves: readonly StudyMove[]
  from: number
  cursor: number
  disabled: boolean
  whiteFirst: boolean
  firstMove: number
  onSelect: (index: number) => void
  detail?: (index: number) => string
}) {
  return <ol className={styles.moveList}>
    {moves.map((move, index) => {
      const at = from + index + 1
      return <li key={at}>
        <button type="button" aria-current={at === cursor ? 'step' : undefined} disabled={disabled} onClick={() => onSelect(at)}>
          {index === 0
            ? numberedLabel(from, move.san, whiteFirst, firstMove)
            : moveLabel(from + index, move.san, whiteFirst, firstMove)}
        </button>
        {detail !== undefined && <span className={studyStyles.count}>{detail(index)}</span>}
      </li>
    })}
  </ol>
}

/** The index after the first move that reaches the study position, or 0 when none does. */
function reachIndex(moves: readonly StudyMove[], fen: string | null) {
  if (fen === null) return 0
  const key = positionKey(fen)
  const index = moves.findIndex((move) => positionKey(move.fen) === key)
  return index < 0 ? 0 : index + 1
}

/** The board, side to move, castling, and en passant: move counters differ by transposition. */
function positionKey(fen: string) {
  return fen.split(' ').slice(0, 4).join(' ')
}

function movesText(moves: readonly StudyMove[], whiteFirst: boolean, firstMove: number) {
  return moves.map((move, index) => moveLabel(index, move.san, whiteFirst, firstMove)).join(' ')
}

function player(value: Player) {
  return `${value.title === null ? '' : `${value.title} `}${value.name}${value.rating === null ? '' : ` (${value.rating})`}`
}

function shownTitle(shown: Shown) {
  if (shown.kind === 'main') return 'main line'
  if (shown.kind === 'game') return gameTitle(shown.summary)
  return `${shown.match.chapterName} (${shown.match.study.name})`
}

function gameTitle(summary: GameSummary) {
  return `${summary.white.name} – ${summary.black.name}${summary.year === null ? '' : `, ${summary.year}`}`
}

function resultText(winner: GameSummary['winner']) {
  return winner === 'white' ? '1–0' : winner === 'black' ? '0–1' : '½–½'
}
