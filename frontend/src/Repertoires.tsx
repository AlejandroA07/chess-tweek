import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { positionKey } from './boardPosition'
import { InteractiveChessBoard, type BoardOrientation } from './ChessBoard'
import { moveLabel, NotePanel } from './Openings'
import styles from './Openings.module.css'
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
  addMove,
  COVERAGE_RATINGS,
  COVERAGE_SPEEDS,
  createRepertoire,
  deleteRepertoire,
  exportHref,
  importPgn,
  loadCoverage,
  loadRepertoire,
  loadRepertoires,
  MAX_MOVES,
  MAX_REPERTOIRES,
  MAX_TARGET,
  moveText,
  NAME_MAX_LENGTH,
  PGN_MAX_LENGTH,
  removeMove,
  REPERTOIRES,
  repertoireHref,
  RepertoireRequestError,
  updateRepertoire,
  type Coverage,
  type Gap,
  type ImportResult,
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

/** The Repertoires list (with the form for a new one) or one repertoire's Build view. */
export function Repertoires({ route, onSessionFailure }: Props) {
  return route.kind === 'list'
    ? <RepertoireListPage start={route.start} onSessionFailure={onSessionFailure} />
    : <Builder key={route.id} id={route.id} moves={route.moves} onSessionFailure={onSessionFailure} />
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

function failureText(code: Failure): string {
  switch (code) {
    case 'not_found': return 'This repertoire no longer exists.'
    case 'name_taken': return 'You already have a repertoire with this name. Choose another name.'
    case 'too_many': return `You have the most repertoires Chess Tweek keeps (${MAX_REPERTOIRES}). Delete one to make another.`
    case 'too_many_moves': return `This repertoire holds the most moves Chess Tweek keeps (${MAX_MOVES.toLocaleString()}).`
    case 'already_prepared': return 'You already prepared a move in this position. Remove it first to prepare a different one.'
    case 'not_in_repertoire': return 'This position is not in the repertoire.'
    case 'illegal_move': return 'That move is not legal here.'
    case 'unreadable_pgn': return 'No moves could be read from this PGN. Nothing was added.'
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

  useEffect(() => {
    const controller = new AbortController()
    loadRepertoires(controller.signal).then(setList, (error: unknown) => {
      if (otherFailure(error, onSessionFailure) !== null) setFailed(true)
    })
    return () => controller.abort()
  }, [onSessionFailure])

  return <div className={styles.page}>
    <section className={styles.panel} aria-labelledby="repertoires-title">
      <h2 id="repertoires-title">Your repertoires</h2>
      {failed && <p role="alert">The repertoires could not be loaded. Reload the page to try again.</p>}
      {list === null && !failed && <p role="status">Loading repertoires…</p>}
      {list !== null && list.repertoires.length === 0 && <p className={styles.muted}>No repertoires yet. Make one below.</p>}
      {list !== null && list.repertoires.length > 0 && <ul className={own.repertoireList}>
        {list.repertoires.map((repertoire) => <li key={repertoire.id}>
          <a href={repertoireHref(repertoire.id)}>{repertoire.name}</a>
          <span className={styles.sourceLabel}>{colorName(repertoire.color)}</span>
          <span className={styles.technical}>{startText(repertoire.startMoves)}</span>
          <span className={styles.muted}>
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

  return <section className={styles.panel} aria-labelledby="new-repertoire-title">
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
      <p className={styles.muted}>
        To start later in the game, open the position in the <a href={explorerHref({ from: null, moves: [] })}>Explorer</a> and
        choose “New repertoire from here”. Coverage only counts from the start position.
      </p>
      {message !== null && <p role="alert">{message}</p>}
      {full && <p className={styles.muted}>You have the most repertoires Chess Tweek keeps. Delete one to make another.</p>}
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
  const [line, setLine] = useState<Line | null>(null)
  const [lineFailed, setLineFailed] = useState(false)
  const [cursor, setCursor] = useState(moves.length)
  const [stats, setStats] = useState<StatsState>({ kind: 'loading' })
  const [retry, setRetry] = useState(0)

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
  useEffect(() => {
    if (startFen === null) return
    const controller = new AbortController()
    setLineFailed(false)
    fetchLine(startFen, movesKey === '' ? [] : movesKey.split(','), controller.signal).then((value) => {
      setLine(value)
      setCursor(value.moves.length)
    }, (error: unknown) => {
      if (otherFailure(error, onSessionFailure) !== null) setLineFailed(true)
    })
    return () => controller.abort()
  }, [startFen, movesKey, onSessionFailure])

  const fen = line === null ? null : cursor === 0 ? line.start : line.moves[cursor - 1]?.fen ?? line.fen

  useEffect(() => {
    if (fen === null) return
    const controller = new AbortController()
    setStats({ kind: 'loading' })
    fetchLichess(fen, [...COVERAGE_SPEEDS], [...COVERAGE_RATINGS], controller.signal).then(
      (data) => setStats({ kind: 'ready', data }),
      (error: unknown) => {
        const code = otherFailure(error, onSessionFailure)
        if (code !== null) {
          setStats({
            kind: 'failed',
            code,
            retryAfterSeconds: error instanceof ExplorerRequestError && error.failure.kind === 'rate_limited'
              ? error.failure.retryAfterSeconds : null,
          })
        }
      })
    return () => controller.abort()
  }, [fen, retry, onSessionFailure])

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
    retryStats: () => setRetry((value) => value + 1),
  }
}

function Builder({ id, moves, onSessionFailure }: { id: number; moves: string[]; onSessionFailure: Props['onSessionFailure'] }) {
  const { repertoire, setRepertoire, loadFailure, line, lineFailed, cursor, setCursor, fen, stats, retryStats } =
    useBuilderData(id, moves, onSessionFailure)
  const [orientation, setOrientation] = useState<BoardOrientation | null>(null)
  const [addMoves, setAddMoves] = useState(true)
  // A status line belongs to the line it was written for: it shows only while that line is shown.
  const [status, setStatusState] = useState<{ text: string; line: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [noteEditing, setNoteEditing] = useState(false)
  const [coverage, setCoverage] = useState<CoverageState>({ kind: 'idle' })
  const [gapIndex, setGapIndex] = useState(-1)

  const graph = useMemo(() => repertoire === null ? null : buildGraph(repertoire), [repertoire])

  const lineUcis = useCallback((upTo: number) => line?.moves.slice(0, upTo).map((move) => move.uci) ?? [], [line])

  if (loadFailure !== null) {
    return <div className={styles.explorer}>
      <a className={styles.backLink} href={REPERTOIRES}>Back to Repertoires</a>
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
  const moving = line !== null && !noteEditing && !busy
  const target = repertoire.repertoire.coverageTarget

  const shownLine = lineUcis(cursor).join(',')
  const setStatus = (text: string | null, forLine = shownLine) =>
    setStatusState(text === null ? null : { text, line: forLine })
  const markChanged = () => setCoverage((state) => state.kind === 'ready' ? { ...state, changed: true } : state)

  /** Plays a move from the shown position; with "Add the moves I play" on, the line's new moves join the repertoire. */
  const play = async (uci: string) => {
    if (line === null || fen === null) return
    const playedMoves = [...lineUcis(cursor), uci]
    if (playedMoves.length > 200) return
    if (addMoves) {
      setBusy(true)
      setStatus(null)
      let current = repertoire
      let currentGraph = graph
      const added: string[] = []
      try {
        // Each move of the line from a position in the repertoire is added, in order.
        for (let index = 0; index < playedMoves.length; index++) {
          const from = index === 0 ? line.start : index <= cursor ? line.moves[index - 1].fen : null
          if (from === null) break
          const fromKey = positionKey(from)
          const move = playedMoves[index]
          if (!currentGraph.nodes.has(fromKey) || (currentGraph.byFrom.get(fromKey) ?? []).some((prepared) => prepared.uci === move)) continue
          current = await addMove(id, { fen: from, uci: move })
          currentGraph = buildGraph(current)
          const addedMove = (currentGraph.byFrom.get(fromKey) ?? []).find((prepared) => prepared.uci === move)
          if (addedMove !== undefined) added.push(moveText(from, addedMove.san))
        }
        if (added.length > 0) {
          setRepertoire(current)
          markChanged()
          setStatus(`Added ${added.join(' ')} to the repertoire.`, playedMoves.join(','))
        }
      } catch (error: unknown) {
        setRepertoire(current)
        const code = otherFailure(error, onSessionFailure)
        if (code !== null) setStatus(failureText(code), playedMoves.join(','))
      } finally {
        setBusy(false)
      }
    }
    window.location.hash = repertoireHref(id, playedMoves)
  }

  const remove = async (move: RepertoireMove) => {
    setBusy(true)
    setStatus(null)
    try {
      setRepertoire(await removeMove(id, { fen: move.from, uci: move.uci }))
      markChanged()
      setStatus(`Removed ${moveText(move.from, move.san)} and the moves only it led to.`)
    } catch (error: unknown) {
      const code = otherFailure(error, onSessionFailure)
      if (code !== null) setStatus(failureText(code))
    } finally {
      setBusy(false)
    }
  }

  const checkCoverage = async () => {
    setCoverage({ kind: 'checking' })
    setGapIndex(-1)
    try {
      setCoverage({ kind: 'ready', coverage: await loadCoverage(id), changed: false })
    } catch (error: unknown) {
      const code = otherFailure(error, onSessionFailure)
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
    <a className={styles.backLink} href={REPERTOIRES}>Back to Repertoires</a>
    <div className={styles.workspace}>
      <div className={styles.boardColumn} data-active-board>
        {lineFailed && <p role="alert">This line could not be opened. <a href={repertoireHref(id)}>Back to the start of the repertoire</a>.</p>}
        {fen !== null && <InteractiveChessBoard
          fen={fen}
          orientation={shownOrientation}
          label={`Repertoire ${repertoire.repertoire.name}: ${toMove} to move`}
          disabled={!moving}
          solution={null}
          initialLastMove={cursor > 0 ? line!.moves[cursor - 1].uci : null}
          onMove={(move) => { void play(move) }}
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
        <p className={styles.muted}>{shownOrientation === 'white' ? 'White' : 'Black'} at the bottom. {toMove !== null && `${toMove} to move.`}</p>
        <label className={own.toggle}>
          <input type="checkbox" checked={addMoves} onChange={(event) => setAddMoves(event.target.checked)} />
          Add the moves I play to the repertoire
        </label>
        {noteEditing && <p className={styles.muted} role="status">Save or cancel the note to move to another position.</p>}
        {busy && <p className={styles.muted} role="status">Saving…</p>}
        <p className={own.status} role="status" hidden={status === null || status.line !== shownLine}>
          {status !== null && status.line === shownLine ? status.text : ''}
        </p>
      </div>
      <div className={styles.sideColumn}>
        <section className={styles.panel} aria-labelledby="repertoire-title">
          <h2 id="repertoire-title">{repertoire.repertoire.name}</h2>
          <p className={styles.muted}>
            {colorName(color)} · <span className={styles.technical}>{startText(repertoire.repertoire.startMoves)}</span>
            {' · '}{repertoire.moves.length === 1 ? '1 prepared move' : `${repertoire.moves.length.toLocaleString()} prepared moves`}
          </p>
          <PositionStatus fen={fen} inRepertoire={inRepertoire} ownerToMove={ownerToMove} prepared={preparedHere} />
          {sans.length > 0 && <ol className={styles.moveList} aria-label="Line from the repertoire's start">
            {sans.map((san, index) => <li key={index}>
              <button type="button" aria-current={index + 1 === cursor ? 'step' : undefined} disabled={!moving} onClick={() => setCursor(index + 1)}>
                {moveLabel(index, san, whiteFirst, firstMove)}
              </button>
            </li>)}
          </ol>}
          {preparedHere.length > 0 && <PreparedMoves moves={preparedHere} disabled={!moving}
            onOpen={(move) => { window.location.hash = repertoireHref(id, [...lineUcis(cursor), move.uci]) }}
            onRemove={(move) => void remove(move)} />}
        </section>
        <CoveragePanel state={coverage} target={target} gapIndex={gapIndex} disabled={!moving}
          onCheck={() => void checkCoverage()} onGoToGap={goToGap} />
        <NotePanel fen={fen} onEditingChange={setNoteEditing} onSessionFailure={onSessionFailure} />
        <section className={styles.panel} aria-labelledby="replies-title">
          <h2 id="replies-title">Moves played here</h2>
          <p className={styles.muted}>From {COVERAGE_GAMES}, the games coverage counts.</p>
          <ExplorerMoves state={stats} target={target} inRepertoire={inRepertoire} ownerToMove={ownerToMove}
            prepared={preparedHere} nodes={graph.nodes} canPlay={moving} onPlay={(uci) => void play(uci)} onRetry={retryStats} />
        </section>
        <LinesPanel repertoire={repertoire} graph={graph} currentKey={key} />
        <SettingsPanel repertoire={repertoire} onSaved={(value) => { setRepertoire(value); markChanged() }} onSessionFailure={onSessionFailure} />
        <ImportExportPanel repertoire={repertoire} onImported={(value) => { setRepertoire(value); markChanged() }} onSessionFailure={onSessionFailure} />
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
    return <p className={own.positionStatus}>Not in this repertoire. With “Add the moves I play” on, moves played from a position in the repertoire are added.</p>
  }
  if (ownerToMove) {
    return <p className={own.positionStatus} data-kind={prepared.length === 0 ? 'gap' : 'ready'}>
      {prepared.length === 0
        ? 'Your move: nothing prepared yet. Play the move you want to prepare.'
        : `Your move: you play ${moveText(fen, prepared[0].san)}.`}
    </p>
  }
  return <p className={own.positionStatus} data-kind="ready">
    {prepared.length === 0
      ? 'Opponent to move: no replies prepared yet. Play the replies you want to be ready for.'
      : `Opponent to move: ${prepared.length === 1 ? '1 reply' : `${prepared.length} replies`} prepared.`}
  </p>
}

function PreparedMoves({ moves, disabled, onOpen, onRemove }: {
  moves: RepertoireMove[]
  disabled: boolean
  onOpen: (move: RepertoireMove) => void
  onRemove: (move: RepertoireMove) => void
}) {
  const [confirming, setConfirming] = useState<string | null>(null)
  return <div>
    <h3>Prepared here</h3>
    <ul className={own.prepared}>
      {moves.map((move) => <li key={move.uci}>
        <button type="button" className={styles.technical} disabled={disabled} onClick={() => onOpen(move)}>{moveText(move.from, move.san)}</button>
        {confirming === move.uci
          ? <span className={styles.confirm} role="group" aria-label={`Remove ${move.san}`}>
            <span>Remove {moveText(move.from, move.san)} and the moves only it leads to?</span>
            <button type="button" autoFocus onClick={() => setConfirming(null)}>Keep move</button>
            <button type="button" className={own.danger} disabled={disabled} onClick={() => { setConfirming(null); onRemove(move) }}>Remove</button>
          </span>
          : <button type="button" className={styles.textButton} disabled={disabled} onClick={() => setConfirming(move.uci)}>Remove</button>}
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
  if (state.kind === 'failed') {
    return <div className={styles.notice} role="alert">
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
    if (!inRepertoire || ownerToMove) return <span className={styles.muted}>—</span>
    if (count < target) return <span className={styles.muted}>Below target</span>
    return <span className={own.chip} data-kind="gap">Gap</span>
  }
  return <div className={styles.statistics}>
    {data.opening !== null && <p className={styles.opening}><span className={styles.technical}>{data.opening.eco}</span> {data.opening.name}</p>}
    {data.stale && <p className={styles.notice} role="status">Lichess could not be reached, so these are the results saved on {new Date(data.fetchedAt).toLocaleDateString()}.</p>}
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
        <p className={styles.muted}>A gap is a reply played in at least {target.toLocaleString()} games with no prepared answer. A reply that reaches a prepared position by another move order counts as covered in the coverage check.</p>}
    </>}
    <p className={styles.muted}>Statistics from the Lichess opening explorer, saved {new Date(data.fetchedAt).toLocaleString()}.</p>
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
  return <section className={styles.panel} aria-labelledby="coverage-title">
    <h2 id="coverage-title">Coverage</h2>
    <p className={styles.muted}>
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
    {state.kind === 'failed' && <p role="alert">{failureText(state.code)}</p>}
    {coverage !== null && <div role="status">
      <p className={own.coverageLine}>
        {coverage.stop === 'complete'
          ? <><strong className={styles.technical}>{coverage.coveredPercent}%</strong> covered ·{' '}</>
          : <>At most <strong className={styles.technical}>{coverage.coveredPercent}%</strong> covered so far ·{' '}</>}
        {gaps.length === 0 ? 'no gaps' : gaps.length === 1 ? '1 gap' : `${gaps.length} gaps`} ·{' '}
        {coverage.checkedPositions === 1 ? '1 position checked' : `${coverage.checkedPositions} positions checked`}
      </p>
      {coverage.stop === 'rate_limited' && <p className={styles.notice}>Lichess asked Chess Tweek to slow down, so the check stopped. Check again in {coverage.retryAfterSeconds ?? 60} seconds to continue.</p>}
      {coverage.stop === 'unavailable' && <p className={styles.notice}>Lichess could not be reached, so the check stopped. Positions already checked are saved; check again to continue.</p>}
      {coverage.stop === 'unfinished' && <p className={styles.notice}>The check stopped after {coverage.checkedPositions} positions. Check again to continue; positions already checked come back at once.</p>}
      {coverage.stop !== 'complete' && <p className={styles.muted}>Gaps in the positions not checked yet are not counted, so the real share may be lower.</p>}
      {state.kind === 'ready' && state.changed && <p className={styles.muted}>The repertoire changed since this check.</p>}
    </div>}
    {gaps.length > 0 && <ol className={own.gapList} aria-label="Gaps, in repertoire order">
      {gaps.slice(0, 30).map((gap, index) => <li key={index}>
        <button type="button" disabled={disabled} aria-current={index === gapIndex ? 'step' : undefined} onClick={() => onGoToGap(index, gap)}>
          <GapText gap={gap} />
        </button>
        <span className={styles.technical}>{gap.games.toLocaleString()} games</span>
      </li>)}
    </ol>}
    {gaps.length > 30 && <p className={styles.muted}>And {gaps.length - 30} more gaps; “Go to next gap” reaches them all.</p>}
  </section>
}

function GapText({ gap }: { gap: Gap }) {
  const moves = gap.path.length
  const after = <span className={styles.technical}>{moves === 0 ? 'the start' : moves === 1 ? '1 move' : `${moves} moves`}</span>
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
          <a href={repertoireHref(repertoire.repertoire.id, childPath)} className={styles.technical}
            aria-current={childKey === currentKey ? 'location' : undefined}>
            {moveText(move.from, move.san)}
          </a>
          {transposes && <span className={styles.muted}> (transposes)</span>}
          {!transposes && render(move.to, childPath)}
        </li>
      })}
    </ul>
  }
  return <section className={styles.panel} aria-labelledby="lines-title">
    <h2 id="lines-title">All lines</h2>
    <div className={styles.noteActions}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the lines' : 'Show the lines'}</button>
    </div>
    {open && (repertoire.moves.length === 0
      ? <p className={styles.muted}>No moves prepared yet.</p>
      : <>{render(repertoire.startFen, [])}{limit.left <= 0 && <p className={styles.muted}>The first 400 moves are shown.</p>}</>)}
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

  return <section className={styles.panel} aria-labelledby="settings-title">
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
      <p id={`${targetId}-help`} className={styles.muted}>A line counts as covered once fewer games than this reach it. Lower means deeper preparation.</p>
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

function ImportExportPanel({ repertoire, onImported, onSessionFailure }: {
  repertoire: Repertoire
  onImported: (value: Repertoire) => void
  onSessionFailure: Props['onSessionFailure']
}) {
  const textId = useId()
  const fileId = useId()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  return <section className={styles.panel} aria-labelledby="pgn-title">
    <h2 id="pgn-title">PGN</h2>
    <p><a className={styles.studyLink} href={exportHref(repertoire.repertoire.id)} download>Export as PGN</a></p>
    <p className={styles.muted}>The export holds every line, with your notes as comments.</p>
    <form className={own.form} onSubmit={(event) => {
      event.preventDefault()
      if (text.trim() === '') return
      setBusy(true)
      setMessage(null)
      setResult(null)
      importPgn(repertoire.repertoire.id, text).then((value) => {
        onImported(value.detail)
        setResult(value)
        setText('')
        if (fileRef.current !== null) fileRef.current.value = ''
      }, (error: unknown) => {
        const code = otherFailure(error, onSessionFailure)
        if (code !== null) setMessage(failureText(code))
      }).finally(() => setBusy(false))
    }}>
      <label htmlFor={fileId}>Import a PGN file</label>
      <input id={fileId} ref={fileRef} type="file" accept=".pgn,text/plain,application/x-chess-pgn" onChange={(event) => {
        const file = event.target.files?.[0]
        if (file === undefined) return
        if (file.size > PGN_MAX_LENGTH) {
          setMessage('This file is larger than 1 MB. Nothing was added.')
          return
        }
        void file.text().then(setText)
      }} />
      <label htmlFor={textId}>Or paste PGN</label>
      <textarea id={textId} rows={6} value={text} maxLength={PGN_MAX_LENGTH} onChange={(event) => setText(event.target.value)} />
      <p className={styles.muted}>
        Moves from positions in this repertoire are added with their side lines; earlier moves just lead there. Where you
        already prepared a different move for {colorName(repertoire.repertoire.color)}, yours stays. Comments become notes only
        on positions without one.
      </p>
      {message !== null && <p role="alert">{message}</p>}
      {result !== null && <p role="status">{importText(result)}</p>}
      <div className={styles.noteActions}>
        <button type="submit" className={styles.primaryButton} disabled={busy || text.trim() === ''}>{busy ? 'Importing…' : 'Import'}</button>
      </div>
    </form>
  </section>
}

export function importText(result: ImportResult) {
  const parts = [
    `Read ${result.games === 1 ? '1 game' : `${result.games} games`}.`,
    `Added ${result.added === 1 ? '1 move' : `${result.added.toLocaleString()} moves`}${result.alreadyThere > 0 ? ` (${result.alreadyThere.toLocaleString()} already there)` : ''}.`,
  ]
  if (result.skippedAlternatives > 0) {
    parts.push(`Kept your prepared move in ${result.skippedAlternatives === 1 ? '1 position' : `${result.skippedAlternatives} positions`} where the PGN had another.`)
  }
  parts.push(`${result.notesAdded === 1 ? '1 comment' : `${result.notesAdded} comments`} became notes${result.notesKept > 0 ? `; ${result.notesKept} positions kept their note` : ''}.`)
  if (result.illegalLines > 0) parts.push(`${result.illegalLines === 1 ? '1 line stopped' : `${result.illegalLines} lines stopped`} at a move that could not be read.`)
  if (result.truncated) parts.push(`The repertoire reached ${MAX_MOVES.toLocaleString()} moves, so the rest was left out.`)
  return parts.join(' ')
}
