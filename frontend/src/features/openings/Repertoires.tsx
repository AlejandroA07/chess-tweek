import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query'
import { positionKey } from '../../shared/chess/boardPosition'
import { lastMoveText } from '../../shared/chess/moveCount'
import { RepertoireTrainer, TrainButton } from './RepertoireTrainer'
import { InteractiveChessBoard, type BoardOrientation } from '../../shared/chess/ChessBoard'
import { moveLabel, NotePanel } from './Openings'
import styles from './Openings.module.css'
import panelStyles from '../../shared/ui/Panel.module.css'
import { failureView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { NeedsPiece } from '../../shared/ui/NeedsPiece'
import own from './Repertoires.module.css'
import {
  explorerHref,
  ExplorerRequestError,
  type ExplorerFailure,
  fetchLichess,
  fetchLine,
  games,
  percent,
  type LichessStatistics,
  type Line,
} from './openingExplorer'
import {
  COVERAGE_RATINGS,
  COVERAGE_SPEEDS,
  createRepertoire,
  deleteRepertoire,
  exportHref,
  loadCoverage,
  loadRepertoire,
  loadRepertoires,
  MAX_REPERTOIRES,
  MAX_TARGET,
  moveText,
  NAME_MAX_LENGTH,
  REPERTOIRES,
  repertoireHref,
  RepertoireRequestError,
  updateRepertoire,
  type Coverage,
  type Gap,
  type Repertoire,
  type RepertoireColor,
  type RepertoireFailure,
  type RepertoireList,
  type RepertoireMove,
  type RepertoireRoute,
} from './repertoireApi'

type SessionFailure = 'not_connected' | 'session_unavailable'
type Props = { route: RepertoireRoute; onSessionFailure: (failure: SessionFailure) => void }

/** The coverage games, as the page names them (owner decision, 2026-12-05). */
const COVERAGE_GAMES = 'Lichess Rapid games rated 1600–1999'

/** The Repertoires list (with the form for a new one), one repertoire's view, or a training session. */
export function Repertoires({ route, onSessionFailure }: Props) {
  switch (route.kind) {
    case 'list': return <RepertoireListPage start={route.start} onSessionFailure={onSessionFailure} />
    case 'builder': return <Builder key={route.id} id={route.id} moves={route.moves} onSessionFailure={onSessionFailure} />
    case 'trainer': return <RepertoireTrainer key={route.sessionId} sessionId={route.sessionId} onSessionFailure={onSessionFailure} />
  }
}

/** Why a request failed: a repertoire request or a Lichess explorer request. */
type Failure = RepertoireFailure | ExplorerFailure['kind']

/**
 * Hands a lost session to the app and returns null; returns any other failure's code, or null for
 * a cancelled request.
 */
function otherFailure(error: unknown, onSessionFailure: (failure: SessionFailure) => void): Failure | null {
  if (error instanceof DOMException && error.name === 'AbortError') return null
  const code: Failure = error instanceof RepertoireRequestError ? error.code
    : error instanceof ExplorerRequestError ? error.failure.kind
      : 'unavailable'
  if (code === 'not_connected' || code === 'session_unavailable') {
    onSessionFailure(code)
    return null
  }
  return code
}

/**
 * As {@link otherFailure}, but a missing Lichess connection is also shown where the Lichess games
 * would be: the profile works without Lichess, so the repertoire goes on (decision 14).
 */
function statsFailure(error: unknown, onSessionFailure: (failure: SessionFailure) => void): Failure | null {
  const lichessMissing = error instanceof ExplorerRequestError ? error.failure.kind === 'not_connected'
    : error instanceof RepertoireRequestError && error.code === 'not_connected'
  if (lichessMissing) {
    onSessionFailure('not_connected')
    return 'not_connected'
  }
  return otherFailure(error, onSessionFailure)
}

function failureText(code: Failure): string {
  switch (code) {
    case 'not_found': return 'This repertoire no longer exists.'
    case 'name_taken': return 'You already have a repertoire with this name. Choose another name.'
    case 'too_many': return `You have the most repertoires Chess Tweek keeps (${MAX_REPERTOIRES}). Delete one to make another.`
    case 'illegal_move': return 'That move is not legal here.'
    case 'invalid': return 'Chess Tweek could not accept this. Check what you entered.'
    default: return 'Chess Tweek could not reach its local service. Nothing has changed; try again.'
  }
}

function startText(startMoves: readonly string[]) {
  return startMoves.length === 0
    ? 'From the first move'
    : `After ${startMoves.map((move, index) => moveLabel(index, move, true)).join(' ')}`
}

function colorName(color: RepertoireColor) {
  return color === 'white' ? 'White' : 'Black'
}

function RepertoireListPage({ start, onSessionFailure }: { start: string[]; onSessionFailure: Props['onSessionFailure'] }) {
  const [list, setList] = useState<RepertoireList | null>(null)
  const [failed, setFailed] = useState(false)
  // Raised by Try again: the repertoires are read once more.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    loadRepertoires(controller.signal).then(setList, (error: unknown) => {
      if (otherFailure(error, onSessionFailure) !== null) setFailed(true)
    })
    return () => controller.abort()
  }, [onSessionFailure, attempt])

  return <div className={styles.page}>
    <section className={panelStyles.panel} aria-labelledby="repertoires-title">
      <h2 id="repertoires-title">Your repertoires</h2>
      {failed && <div className={panelStyles.notice} role="alert">
        <p>The repertoires could not be loaded.</p>
        <button type="button" onClick={() => {
          setFailed(false)
          setAttempt((count) => count + 1)
        }}>Try again</button>
      </div>}
      {list === null && !failed && <p role="status">Loading repertoires…</p>}
      {list !== null && list.repertoires.length === 0 && <p className={panelStyles.muted}>No repertoires yet. Make one below.</p>}
      {list !== null && list.repertoires.length > 0 && <ul className={own.repertoireList}>
        {list.repertoires.map((repertoire) => <li key={repertoire.id}>
          <Link to={routePath(repertoireHref(repertoire.id))}>{repertoire.name}</Link>
          <span className={styles.sourceLabel}>{colorName(repertoire.color)}</span>
          <span className={styles.technical}>{startText(repertoire.startMoves)}</span>
          <span className={panelStyles.muted}>
            {repertoire.moveCount === 1 ? '1 prepared move' : `${repertoire.moveCount.toLocaleString()} prepared moves`}
            {' · '}covered below {repertoire.coverageTarget.toLocaleString()} games
          </span>
        </li>)}
      </ul>}
    </section>
    <NewRepertoire start={start} full={list !== null && list.repertoires.length >= list.limit} onSessionFailure={onSessionFailure} />
  </div>
}

function NewRepertoire({ start, full, onSessionFailure }: {
  start: string[]
  full: boolean
  onSessionFailure: Props['onSessionFailure']
}) {
  const nameId = useId()
  const [name, setName] = useState('')
  const [line, setLine] = useState<Line | null>(null)
  const [color, setColor] = useState<RepertoireColor>('white')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (start.length === 0) return
    const controller = new AbortController()
    fetchLine(null, start, controller.signal).then((value) => {
      setLine(value)
      // The side to move at the start is usually the repertoire's opponent: after 1.e4 it is Black's repertoire.
      setColor(value.fen.split(' ')[1] === 'b' ? 'black' : 'white')
    }, (error: unknown) => {
      if (otherFailure(error, onSessionFailure) !== null) setMessage('This start position could not be read.')
    })
    return () => controller.abort()
  }, [start, onSessionFailure])

  const startSans = line?.moves.map((move) => move.san) ?? []

  return <section className={panelStyles.panel} aria-labelledby="new-repertoire-title">
    <h2 id="new-repertoire-title">New repertoire</h2>
    <form className={own.form} onSubmit={(event) => {
      event.preventDefault()
      if (name.trim() === '') return
      setBusy(true)
      setMessage(null)
      createRepertoire(name.trim(), color, start).then((created) => {
        window.location.hash = repertoireHref(created.repertoire.id)
      }, (error: unknown) => {
        const code = otherFailure(error, onSessionFailure)
        if (code !== null) setMessage(failureText(code))
      }).finally(() => setBusy(false))
    }}>
      <label htmlFor={nameId}>Name</label>
      <input id={nameId} value={name} maxLength={NAME_MAX_LENGTH} required onChange={(event) => setName(event.target.value)} />
      <fieldset className={styles.choice}>
        <legend>You play</legend>
        {(['white', 'black'] as const).map((value) => <label key={value}>
          <input type="radio" name="repertoire-color" value={value} checked={color === value} onChange={() => setColor(value)} />
          {colorName(value)}
        </label>)}
      </fieldset>
      <p>
        <strong>Starts:</strong>{' '}
        <span className={styles.technical}>{start.length === 0 ? 'From the first move' : line === null ? 'Loading…' : startText(startSans)}</span>
      </p>
      <p className={panelStyles.muted}>
        To start later in the game, open the position in the <Link to={routePath(explorerHref({ from: null, moves: [] }))}>Explorer</Link> and
        choose “New repertoire from here”. Coverage only counts from the start position.
      </p>
      {message !== null && <p role="alert">{message}</p>}
      {full && <p className={panelStyles.muted}>You have the most repertoires Chess Tweek keeps. Delete one to make another.</p>}
      <div className={styles.noteActions}>
        <button type="submit" className={styles.primaryButton} disabled={busy || full || (start.length > 0 && line === null)}>
          {busy ? 'Creating…' : 'Create repertoire'}
        </button>
      </div>
    </form>
  </section>
}

type StatsState =
  | { kind: 'loading' }
  | { kind: 'ready'; data: LichessStatistics }
  | { kind: 'failed'; code: Failure; retryAfterSeconds: number | null }

type CoverageState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'ready'; coverage: Coverage; changed: boolean }
  | { kind: 'failed'; code: Failure }

/**
 * What the Builder shows: the repertoire, the line opened from its start with the cursor on it, the
 * position at the cursor, and the Lichess games there. Each is loaded again when what it depends on
 * changes, and a lost session goes to the app.
 */
function useBuilderData(id: number, moves: string[], onSessionFailure: Props['onSessionFailure']) {
  const [repertoire, setRepertoire] = useState<Repertoire | null>(null)
  const [loadFailure, setLoadFailure] = useState<Failure | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    loadRepertoire(id, controller.signal).then(setRepertoire, (error: unknown) => {
      const code = otherFailure(error, onSessionFailure)
      if (code !== null) setLoadFailure(code)
    })
    return () => controller.abort()
  }, [id, onSessionFailure])

  const startFen = repertoire?.startFen ?? null
  const movesKey = moves.join(',')
  // While a new line loads, the previous one stays on the board.
  const lineQuery = useQuery({
    queryKey: ['repertoire', 'line', startFen, movesKey],
    queryFn: startFen === null
      ? skipToken
      : ({ signal }) => fetchLine(startFen, movesKey === '' ? [] : movesKey.split(','), signal),
    placeholderData: keepPreviousData,
  })
  const lineFailure = useReadFailure(lineQuery, otherFailure, onSessionFailure, ignoreFailure)
  const line = lineQuery.data ?? null
  const lineFailed = lineQuery.isError && !lineQuery.isFetching && lineFailure !== null

  // The move the owner stepped to in this line; until they step, the end of the line.
  const [picked, setPicked] = useState<{ line: string; at: number } | null>(null)
  const cursor = picked !== null && picked.line === movesKey ? picked.at : line?.moves.length ?? moves.length
  const setCursor = (at: number) => setPicked({ line: movesKey, at })

  const fen = line === null ? null : cursor === 0 ? line.start : line.moves[cursor - 1]?.fen ?? line.fen

  const statsQuery = useQuery({
    queryKey: ['repertoire', 'lichess', fen],
    queryFn: fen === null ? skipToken : ({ signal }) => fetchLichess(fen, [...COVERAGE_SPEEDS], [...COVERAGE_RATINGS], signal),
  })
  const statsCode = useReadFailure(statsQuery, statsFailure, onSessionFailure, ignoreFailure)
  const statsView = failureView(statsQuery, statsCode)
  const statsError = statsQuery.error
  const stats: StatsState = statsView.kind === 'failed'
    ? {
        kind: 'failed',
        code: statsView.failure,
        retryAfterSeconds: statsError instanceof ExplorerRequestError && statsError.failure.kind === 'rate_limited'
          ? statsError.failure.retryAfterSeconds : null,
      }
    : statsView

  return {
    repertoire,
    setRepertoire,
    loadFailure,
    line,
    lineFailed,
    cursor,
    setCursor,
    fen,
    stats,
    retryStats: () => void statsQuery.refetch(),
  }
}

function Builder({ id, moves, onSessionFailure }: { id: number; moves: string[]; onSessionFailure: Props['onSessionFailure'] }) {
  const { repertoire, setRepertoire, loadFailure, line, lineFailed, cursor, setCursor, fen, stats, retryStats } =
    useBuilderData(id, moves, onSessionFailure)
  const [orientation, setOrientation] = useState<BoardOrientation | null>(null)
  const [noteEditing, setNoteEditing] = useState(false)
  const [coverage, setCoverage] = useState<CoverageState>({ kind: 'idle' })
  const [gapIndex, setGapIndex] = useState(-1)

  const graph = useMemo(() => repertoire === null ? null : buildGraph(repertoire), [repertoire])

  const lineUcis = useCallback((upTo: number) => line?.moves.slice(0, upTo).map((move) => move.uci) ?? [], [line])

  if (loadFailure !== null) {
    return <div className={styles.explorer}>
      <Link className={styles.backLink} to={routePath(REPERTOIRES)}>Back to Repertoires</Link>
      <p role="alert">{failureText(loadFailure)}</p>
    </div>
  }
  if (repertoire === null || graph === null) return <p role="status">Loading the repertoire…</p>

  const color = repertoire.repertoire.color
  const shownOrientation = orientation ?? color
  const key = fen === null ? null : positionKey(fen)
  const inRepertoire = key !== null && graph.nodes.has(key)
  const preparedHere = key === null ? [] : graph.byFrom.get(key) ?? []
  const ownerToMove = fen !== null && (fen.split(' ')[1] === 'w') === (color === 'white')
  const toMove = fen === null ? null : fen.split(' ')[1] === 'w' ? 'White' : 'Black'
  const moving = line !== null && !noteEditing
  const target = repertoire.repertoire.coverageTarget

  const markChanged = () => setCoverage((state) => state.kind === 'ready' ? { ...state, changed: true } : state)

  /** Plays a move from the shown position to explore; the repertoire does not change. */
  const play = (uci: string) => {
    const playedMoves = [...lineUcis(cursor), uci]
    if (playedMoves.length > 200) return
    window.location.hash = repertoireHref(id, playedMoves)
  }

  const checkCoverage = async () => {
    setCoverage({ kind: 'checking' })
    setGapIndex(-1)
    try {
      setCoverage({ kind: 'ready', coverage: await loadCoverage(id), changed: false })
    } catch (error: unknown) {
      const code = statsFailure(error, onSessionFailure)
      setCoverage(code === null ? { kind: 'idle' } : { kind: 'failed', code })
    }
  }

  const goToGap = (index: number, gap: Gap) => {
    setGapIndex(index)
    // A reply gap opens after the reply, where the answer is needed; the others open at their position.
    window.location.hash = repertoireHref(id, gap.kind === 'reply' && gap.uci !== null ? [...gap.path, gap.uci] : gap.path)
  }

  const sans = line?.moves.map((move) => move.san) ?? []
  const whiteFirst = line === null || line.start.split(' ')[1] === 'w'
  const firstMove = line === null ? 1 : Number(line.start.split(' ')[5]) || 1

  return <div className={styles.explorer}>
    <Link className={styles.backLink} to={routePath(REPERTOIRES)}>Back to Repertoires</Link>
    <div className={styles.workspace}>
      <div className={styles.boardColumn} data-active-board>
        {lineFailed && <p role="alert">This line could not be opened. <Link to={routePath(repertoireHref(id))}>Back to the start of the repertoire</Link>.</p>}
        {fen !== null && <InteractiveChessBoard
          fen={fen}
          orientation={shownOrientation}
          label={`Repertoire ${repertoire.repertoire.name}: ${toMove} to move`}
          disabled={!moving}
          solution={null}
          initialLastMove={cursor > 0 ? line!.moves[cursor - 1].uci : null}
          onMove={play}
          navigation={{
            atStart: !moving || cursor === 0,
            atEnd: !moving || cursor >= (line?.moves.length ?? 0),
            onStep: (step) => setCursor(step === 'start' ? 0 : step === 'back' ? cursor - 1
              : step === 'forward' ? cursor + 1 : line?.moves.length ?? 0),
          }}
        />}
        <div className={styles.boardControls}>
          <button type="button" onClick={() => setOrientation(shownOrientation === 'white' ? 'black' : 'white')}>Flip Board</button>
        </div>
        <p className={panelStyles.muted}>{shownOrientation === 'white' ? 'White' : 'Black'} at the bottom. {toMove !== null && `${toMove} to move.`}</p>
        {noteEditing && <p className={panelStyles.muted} role="status">Save or cancel the note to move to another position.</p>}
      </div>
      <div className={styles.sideColumn}>
        <section className={panelStyles.panel} aria-labelledby="repertoire-title">
          <h2 id="repertoire-title">{repertoire.repertoire.name}</h2>
          <p className={panelStyles.muted}>
            {colorName(color)} · <span className={styles.technical}>{startText(repertoire.repertoire.startMoves)}</span>
            {' · '}{repertoire.moves.length === 1 ? '1 prepared move' : `${repertoire.moves.length.toLocaleString()} prepared moves`}
          </p>
          <TrainButton repertoireId={id} onSessionFailure={onSessionFailure} />
          <PositionStatus fen={fen} inRepertoire={inRepertoire} ownerToMove={ownerToMove} prepared={preparedHere} />
          {sans.length > 0 && <ol className={styles.moveList} aria-label="Line from the repertoire's start">
            {sans.map((san, index) => <li key={index}>
              <button type="button" aria-current={index + 1 === cursor ? 'step' : undefined} disabled={!moving} onClick={() => setCursor(index + 1)}>
                {moveLabel(index, san, whiteFirst, firstMove)}
              </button>
            </li>)}
          </ol>}
          {preparedHere.length > 0 && <PreparedMoves moves={preparedHere} disabled={!moving}
            onOpen={(move) => { window.location.hash = repertoireHref(id, [...lineUcis(cursor), move.uci]) }} />}
        </section>
        <CoveragePanel state={coverage} target={target} gapIndex={gapIndex} disabled={!moving}
          onCheck={() => void checkCoverage()} onGoToGap={goToGap} />
        <NotePanel fen={fen} onEditingChange={setNoteEditing} onSessionFailure={onSessionFailure} />
        <section className={panelStyles.panel} aria-labelledby="replies-title">
          <h2 id="replies-title">Moves played here</h2>
          <p className={panelStyles.muted}>From {COVERAGE_GAMES}, the games coverage counts.</p>
          <ExplorerMoves state={stats} target={target} inRepertoire={inRepertoire} ownerToMove={ownerToMove}
            prepared={preparedHere} nodes={graph.nodes} canPlay={moving} onPlay={play} onRetry={retryStats} />
        </section>
        <LinesPanel repertoire={repertoire} graph={graph} currentKey={key} />
        <SettingsPanel repertoire={repertoire} onSaved={(value) => { setRepertoire(value); markChanged() }} onSessionFailure={onSessionFailure} />
        <ExportPanel repertoire={repertoire} />
      </div>
    </div>
  </div>
}

type Graph = { byFrom: Map<string, RepertoireMove[]>; nodes: Set<string>; startKey: string }

function buildGraph(repertoire: Repertoire): Graph {
  const byFrom = new Map<string, RepertoireMove[]>()
  const startKey = positionKey(repertoire.startFen)
  const nodes = new Set<string>([startKey])
  for (const move of repertoire.moves) {
    const from = positionKey(move.from)
    byFrom.set(from, [...byFrom.get(from) ?? [], move])
    nodes.add(positionKey(move.to))
  }
  return { byFrom, nodes, startKey }
}

function PositionStatus({ fen, inRepertoire, ownerToMove, prepared }: {
  fen: string | null
  inRepertoire: boolean
  ownerToMove: boolean
  prepared: RepertoireMove[]
}) {
  if (fen === null) return null
  if (!inRepertoire) {
    return <p className={own.positionStatus}>Not in this repertoire. Moves played here only explore.</p>
  }
  if (ownerToMove) {
    return <p className={own.positionStatus} data-kind={prepared.length === 0 ? 'gap' : 'ready'}>
      {prepared.length === 0
        ? 'Your move: nothing prepared yet.'
        : `Your move: you play ${moveText(fen, prepared[0].san)}.`}
    </p>
  }
  return <p className={own.positionStatus} data-kind="ready">
    {prepared.length === 0
      ? 'Opponent to move: no replies prepared yet.'
      : `Opponent to move: ${prepared.length === 1 ? '1 reply' : `${prepared.length} replies`} prepared.`}
  </p>
}

function PreparedMoves({ moves, disabled, onOpen }: {
  moves: RepertoireMove[]
  disabled: boolean
  onOpen: (move: RepertoireMove) => void
}) {
  return <div>
    <h3>Prepared here</h3>
    <ul className={own.prepared}>
      {moves.map((move) => <li key={move.uci}>
        <button type="button" className={styles.technical} disabled={disabled} onClick={() => onOpen(move)}>{moveText(move.from, move.san)}</button>
      </li>)}
    </ul>
  </div>
}

function ExplorerMoves({ state, target, inRepertoire, ownerToMove, prepared, nodes, canPlay, onPlay, onRetry }: {
  state: StatsState
  target: number
  inRepertoire: boolean
  ownerToMove: boolean
  prepared: RepertoireMove[]
  nodes: Set<string>
  canPlay: boolean
  onPlay: (uci: string) => void
  onRetry: () => void
}) {
  if (state.kind === 'loading') return <p role="status">Loading Lichess games…</p>
  if (state.kind === 'failed' && state.code === 'not_connected') return <NeedsPiece piece="lichess" />
  if (state.kind === 'failed') {
    return <div className={panelStyles.notice} role="alert">
      <p>{state.code === 'rate_limited'
        ? `Lichess asked Chess Tweek to slow down. Try again in ${state.retryAfterSeconds ?? 60} seconds.`
        : state.code === 'lichess_unavailable'
          ? 'The Lichess explorer could not be reached. Your repertoire still works.'
          : 'The Lichess games could not be loaded.'}</p>
      <button type="button" onClick={onRetry}>Try again</button>
    </div>
  }
  const data = state.data
  const total = games(data.results)
  const preparedUcis = new Set(prepared.map((move) => move.uci))
  const status = (uci: string, count: number): ReactNode => {
    if (preparedUcis.has(uci)) return <span className={own.chip} data-kind="ready">{ownerToMove ? 'Your move' : 'Prepared'}</span>
    if (!inRepertoire || ownerToMove) return <span className={panelStyles.muted}>—</span>
    if (count < target) return <span className={panelStyles.muted}>Below target</span>
    return <span className={own.chip} data-kind="gap">Gap</span>
  }
  return <div className={styles.statistics}>
    {data.opening !== null && <p className={styles.opening}><span className={styles.technical}>{data.opening.eco}</span> {data.opening.name}</p>}
    {data.stale && <p className={panelStyles.notice} role="status">Lichess could not be reached, so these are the results saved on {new Date(data.fetchedAt).toLocaleDateString()}.</p>}
    {total === 0 ? <p>No games at this level reached this position.</p> : <>
      <p className={styles.summary}>
        <span className={styles.technical}>{total.toLocaleString()}</span> games · White wins {percent(data.results.white, total)} · Draws {percent(data.results.draws, total)} · Black wins {percent(data.results.black, total)}
      </p>
      {inRepertoire && total < target && <p className={own.positionStatus} data-kind="ready">
        Covered: fewer than {target.toLocaleString()} games reach this position.
      </p>}
      <table className={styles.moves}>
        <caption className={styles.visuallyHidden}>Moves played in {COVERAGE_GAMES}</caption>
        <thead>
          <tr>
            <th scope="col">Move</th>
            <th scope="col">Games</th>
            <th scope="col">White / Draws / Black</th>
            <th scope="col">Repertoire</th>
          </tr>
        </thead>
        <tbody>
          {data.moves.map((move) => {
            const count = games(move.results)
            return <tr key={move.uci}>
              <th scope="row"><button type="button" aria-label={`Play ${move.san}`} disabled={!canPlay} onClick={() => onPlay(move.uci)}>{move.san}</button></th>
              <td className={styles.technical}>{count.toLocaleString()}</td>
              <td className={styles.technical}>{percent(move.results.white, count)} / {percent(move.results.draws, count)} / {percent(move.results.black, count)}</td>
              <td>{status(move.uci, count)}</td>
            </tr>
          })}
        </tbody>
      </table>
      {inRepertoire && !ownerToMove && nodes.size > 1 &&
        <p className={panelStyles.muted}>A gap is a reply played in at least {target.toLocaleString()} games with no prepared answer. A reply that reaches a prepared position by another move order counts as covered in the coverage check.</p>}
    </>}
    <p className={panelStyles.muted}>Statistics from the Lichess opening explorer, saved {new Date(data.fetchedAt).toLocaleString()}.</p>
  </div>
}

function CoveragePanel({ state, target, gapIndex, disabled, onCheck, onGoToGap }: {
  state: CoverageState
  target: number
  gapIndex: number
  disabled: boolean
  onCheck: () => void
  onGoToGap: (index: number, gap: Gap) => void
}) {
  const coverage = state.kind === 'ready' ? state.coverage : null
  const gaps = coverage?.gaps ?? []
  const biggest = gaps.reduce((best, gap, index) => best === -1 || gap.games > gaps[best].games ? index : best, -1)
  const next = gaps.length === 0 ? -1 : (gapIndex + 1) % gaps.length
  return <section className={panelStyles.panel} aria-labelledby="coverage-title">
    <h2 id="coverage-title">Coverage</h2>
    <p className={panelStyles.muted}>
      A line is covered once it reaches a position played in fewer than {target.toLocaleString()} {COVERAGE_GAMES}.
    </p>
    <div className={styles.noteActions}>
      <button type="button" className={styles.primaryButton} disabled={state.kind === 'checking'} onClick={onCheck}>
        {state.kind === 'checking' ? 'Checking…' : coverage === null ? 'Check coverage' : 'Check again'}
      </button>
      {coverage !== null && gaps.length > 0 && <>
        <button type="button" disabled={disabled} onClick={() => onGoToGap(next, gaps[next])}>Go to next gap</button>
        <button type="button" disabled={disabled} onClick={() => onGoToGap(biggest, gaps[biggest])}>Go to biggest gap</button>
      </>}
    </div>
    {state.kind === 'checking' && <p role="status">Checking each position with Lichess. The first check can take up to half a minute; positions already checked come from the saved answers.</p>}
    {state.kind === 'failed' && (state.code === 'not_connected'
      ? <NeedsPiece piece="lichess" feature="Checking coverage" />
      : <p role="alert">{failureText(state.code)}</p>)}
    {coverage !== null && <div role="status">
      <p className={own.coverageLine}>
        {coverage.stop === 'complete'
          ? <><strong className={styles.technical}>{coverage.coveredPercent}%</strong> covered ·{' '}</>
          : <>At most <strong className={styles.technical}>{coverage.coveredPercent}%</strong> covered so far ·{' '}</>}
        {gaps.length === 0 ? 'no gaps' : gaps.length === 1 ? '1 gap' : `${gaps.length} gaps`} ·{' '}
        {coverage.checkedPositions === 1 ? '1 position checked' : `${coverage.checkedPositions} positions checked`}
      </p>
      {coverage.stop === 'rate_limited' && <p className={panelStyles.notice}>Lichess asked Chess Tweek to slow down, so the check stopped. Check again in {coverage.retryAfterSeconds ?? 60} seconds to continue.</p>}
      {coverage.stop === 'unavailable' && <p className={panelStyles.notice}>Lichess could not be reached, so the check stopped. Positions already checked are saved; check again to continue.</p>}
      {coverage.stop === 'unfinished' && <p className={panelStyles.notice}>The check stopped after {coverage.checkedPositions} positions. Check again to continue; positions already checked come back at once.</p>}
      {coverage.stop !== 'complete' && <p className={panelStyles.muted}>Gaps in the positions not checked yet are not counted, so the real share may be lower.</p>}
      {state.kind === 'ready' && state.changed && <p className={panelStyles.muted}>The repertoire changed since this check.</p>}
    </div>}
    {gaps.length > 0 && <ol className={own.gapList} aria-label="Gaps, in repertoire order">
      {gaps.slice(0, 30).map((gap, index) => <li key={index}>
        <button type="button" disabled={disabled} aria-current={index === gapIndex ? 'step' : undefined} onClick={() => onGoToGap(index, gap)}>
          <GapText gap={gap} />
        </button>
        <span className={styles.technical}>{gap.games.toLocaleString()} games</span>
      </li>)}
    </ol>}
    {gaps.length > 30 && <p className={panelStyles.muted}>And {gaps.length - 30} more gaps; “Go to next gap” reaches them all.</p>}
  </section>
}

function GapText({ gap }: { gap: Gap }) {
  // Named by the move the gap comes after, not by a count of half-moves (docs/specs/move-counts.md).
  const after = <span className={styles.technical}>{gap.afterSan === null ? 'the start' : lastMoveText(gap.fen, gap.afterSan)}</span>
  if (gap.kind === 'reply' && gap.san !== null) return <>No answer to <span className={styles.technical}>{moveText(gap.fen, gap.san)}</span></>
  if (gap.kind === 'unlisted') return <>Rarer replies Lichess does not list, after {after}</>
  return <>No move prepared after {after}</>
}

/** The repertoire as nested lines; a position reached again by another move order is marked, not repeated. */
function LinesPanel({ repertoire, graph, currentKey }: { repertoire: Repertoire; graph: Graph; currentKey: string | null }) {
  const [open, setOpen] = useState(false)
  const limit = { left: 400 }
  const seen = new Set<string>()
  const render = (fenFrom: string, path: string[]): ReactNode => {
    const key = positionKey(fenFrom)
    if (seen.has(key)) return null
    seen.add(key)
    const children = graph.byFrom.get(key) ?? []
    if (children.length === 0) return null
    return <ul className={own.tree}>
      {children.map((move) => {
        if (limit.left <= 0) return null
        limit.left--
        const childKey = positionKey(move.to)
        const transposes = seen.has(childKey)
        const childPath = [...path, move.uci]
        return <li key={move.uci}>
          <Link to={routePath(repertoireHref(repertoire.repertoire.id, childPath))} className={styles.technical}
            aria-current={childKey === currentKey ? 'location' : undefined}>
            {moveText(move.from, move.san)}
          </Link>
          {transposes && <span className={panelStyles.muted}> (transposes)</span>}
          {!transposes && render(move.to, childPath)}
        </li>
      })}
    </ul>
  }
  return <section className={panelStyles.panel} aria-labelledby="lines-title">
    <h2 id="lines-title">All lines</h2>
    <div className={styles.noteActions}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the lines' : 'Show the lines'}</button>
    </div>
    {open && (repertoire.moves.length === 0
      ? <p className={panelStyles.muted}>No moves prepared yet.</p>
      : <>{render(repertoire.startFen, [])}{limit.left <= 0 && <p className={panelStyles.muted}>The first 400 moves are shown.</p>}</>)}
  </section>
}

function SettingsPanel({ repertoire, onSaved, onSessionFailure }: {
  repertoire: Repertoire
  onSaved: (value: Repertoire) => void
  onSessionFailure: Props['onSessionFailure']
}) {
  const nameId = useId()
  const targetId = useId()
  const summary = repertoire.repertoire
  const [name, setName] = useState(summary.name)
  const [target, setTarget] = useState(String(summary.coverageTarget))
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const targetValue = Number(target)
  const validTarget = Number.isInteger(targetValue) && targetValue >= 1 && targetValue <= MAX_TARGET

  return <section className={panelStyles.panel} aria-labelledby="settings-title">
    <h2 id="settings-title">Settings</h2>
    <form className={own.form} onSubmit={(event) => {
      event.preventDefault()
      if (name.trim() === '' || !validTarget) return
      setBusy(true)
      setMessage(null)
      updateRepertoire(summary.id, name.trim(), targetValue).then((value) => {
        onSaved(value)
        setMessage('Saved.')
      }, (error: unknown) => {
        const code = otherFailure(error, onSessionFailure)
        if (code !== null) setMessage(failureText(code))
      }).finally(() => setBusy(false))
    }}>
      <label htmlFor={nameId}>Name</label>
      <input id={nameId} value={name} maxLength={NAME_MAX_LENGTH} required onChange={(event) => setName(event.target.value)} />
      <label htmlFor={targetId}>Coverage target (games)</label>
      <input id={targetId} type="number" inputMode="numeric" min={1} max={MAX_TARGET} step={1} value={target}
        aria-describedby={`${targetId}-help`} onChange={(event) => setTarget(event.target.value)} />
      <p id={`${targetId}-help`} className={panelStyles.muted}>A line counts as covered once fewer games than this reach it. Lower means deeper preparation.</p>
      {message !== null && <p role="status">{message}</p>}
      <div className={styles.noteActions}>
        <button type="submit" className={styles.primaryButton} disabled={busy || !validTarget}>{busy ? 'Saving…' : 'Save settings'}</button>
        {!confirming && <button type="button" className={styles.textButton} onClick={() => setConfirming(true)}>Delete repertoire</button>}
      </div>
    </form>
    {confirming && <div className={styles.confirm} role="group" aria-label="Delete the repertoire">
      <p>Delete “{summary.name}” and its {summary.moveCount.toLocaleString()} prepared moves? Your notes stay. This cannot be undone.</p>
      <button type="button" autoFocus onClick={() => setConfirming(false)}>Keep repertoire</button>
      <button type="button" className={own.danger} disabled={busy} onClick={() => {
        setBusy(true)
        deleteRepertoire(summary.id).then(() => { window.location.hash = REPERTOIRES }, (error: unknown) => {
          const code = otherFailure(error, onSessionFailure)
          if (code !== null) setMessage(failureText(code))
          setConfirming(false)
        }).finally(() => setBusy(false))
      }}>Delete repertoire</button>
    </div>}
  </section>
}

function ExportPanel({ repertoire }: { repertoire: Repertoire }) {
  return <section className={panelStyles.panel} aria-labelledby="pgn-title">
    <h2 id="pgn-title">PGN</h2>
    <p><a className={styles.studyLink} href={exportHref(repertoire.repertoire.id)} download>Export as PGN</a></p>
    <p className={panelStyles.muted}>The export holds every line, with your notes as comments.</p>
  </section>
}
