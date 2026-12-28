import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import { skipToken, useQuery } from '@tanstack/react-query'
import { InteractiveChessBoard, type BoardOrientation } from '../../shared/chess/ChessBoard'
import { gameReviewHref } from '../games/gameRef'
import { newRepertoireHref } from './repertoireApi'
import { failureOf, otherFailure } from './explorerNotes'
import { NotePanel } from './NotePanel'
import { StudiesAtPosition } from './OpeningStudySources'
import styles from './Openings.module.css'
import panelStyles from '../../shared/ui/Panel.module.css'
import { failureView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { NeedsPiece } from '../../shared/ui/NeedsPiece'
import {
  explorerHref,
  studyHref,
  fetchLichess,
  fetchLine,
  fetchMasters,
  fetchMyGames,
  games,
  percent,
  RATING_GROUPS,
  SPEED_LABELS,
  SPEEDS,
  type Database,
  type ExplorerFailure,
  type ExplorerMove,
  type ExplorerRoute,
  type LichessStatistics,
  type Line,
  type MyGamesFilter,
  type MyGamesStatistics,
  type RatingGroup,
  type Results,
  type Speed,
} from './openingExplorer'

type SessionFailure = 'not_connected' | 'session_unavailable'
type Props = { explore: ExplorerRoute; onSessionFailure: (failure: SessionFailure) => void }

/** The opening explorer board at one position. */
export function Openings({ explore, onSessionFailure }: Props) {
  return <Explorer key={explorerHref(explore)} route={explore} onSessionFailure={onSessionFailure} />
}

const DEFAULT_SPEEDS: Speed[] = ['rapid']
/** The strongest rating group (owner decision, 2026-11-27: strong players only). */
const DEFAULT_RATINGS: RatingGroup[] = [2500]
const DATABASE_LABELS: Record<Database, string> = { masters: 'Masters', lichess: 'Lichess', mine: 'My games' }

function ratingLabel(group: RatingGroup) {
  const index = RATING_GROUPS.indexOf(group)
  const next = RATING_GROUPS[index + 1]
  if (group === 0) return 'Below 1000'
  return next === undefined ? `${group} and above` : `${group}–${next - 1}`
}

/**
 * As {@link otherFailure}, but a missing Lichess connection is also shown where the Lichess games
 * would be: the profile works without Lichess, so the rest of the page goes on (decision 14).
 */
function statsFailure(error: unknown, onSessionFailure: (failure: SessionFailure) => void): ExplorerFailure | null {
  const failure = failureOf(error)
  if (failure?.kind === 'not_connected') onSessionFailure(failure.kind)
  return failure?.kind === 'not_connected' ? failure : otherFailure(error, onSessionFailure)
}

/**
 * A move with its number when White plays it, or when it opens a line with Black to move.
 * {@code firstMove} is the move number of the line's start position.
 */
export function moveLabel(index: number, san: string, whiteFirst: boolean, firstMove = 1) {
  const ply = whiteFirst ? index : index + 1
  if (ply % 2 === 0) return `${firstMove + ply / 2}. ${san}`
  return index === 0 ? `${firstMove + (ply - 1) / 2}… ${san}` : san
}

type ReadyStats =
  | { kind: 'lichess'; data: LichessStatistics }
  | { kind: 'mine'; data: MyGamesStatistics }

type StatsState = { kind: 'loading' } | ReadyStats | { kind: 'failed'; failure: ExplorerFailure }

function Explorer({ route, onSessionFailure }: { route: ExplorerRoute; onSessionFailure: (failure: SessionFailure) => void }) {
  const [line, setLine] = useState<Line | null>(null)
  const [lineFailed, setLineFailed] = useState(false)
  const [cursor, setCursor] = useState(route.moves.length)
  const [orientation, setOrientation] = useState<BoardOrientation>('white')
  const [database, setDatabase] = useState<Database>('masters')
  const [speeds, setSpeeds] = useState<Speed[]>(DEFAULT_SPEEDS)
  const [ratings, setRatings] = useState<RatingGroup[]>(DEFAULT_RATINGS)
  const [mineFilter, setMineFilter] = useState<MyGamesFilter>({ color: '', speed: '', source: '' })

  useEffect(() => {
    const controller = new AbortController()
    fetchLine(route.from, route.moves, controller.signal).then(setLine, (error: unknown) => {
      if (otherFailure(error, onSessionFailure) !== null) setLineFailed(true)
    })
    return () => controller.abort()
  }, [route, onSessionFailure])

  const fen = line === null ? null : cursor === 0 ? line.start : line.moves[cursor - 1]?.fen ?? line.fen
  const speedKey = speeds.join(',')
  const ratingKey = ratings.join(',')

  const statsQuery = useQuery({
    queryKey: ['explorer', 'stats', fen, database, speedKey, ratingKey, mineFilter],
    queryFn: fen === null ? skipToken : ({ signal }): Promise<ReadyStats> => {
      const at = fen
      return database === 'masters'
        ? fetchMasters(at, signal).then((data): ReadyStats => ({ kind: 'lichess', data }))
        : database === 'lichess'
          ? fetchLichess(at, speedKey === '' ? [] : speedKey.split(',') as Speed[],
            ratingKey === '' ? [] : ratingKey.split(',').map(Number) as RatingGroup[], signal)
            .then((data): ReadyStats => ({ kind: 'lichess', data }))
          : fetchMyGames(at, mineFilter, signal).then((data): ReadyStats => ({ kind: 'mine', data }))
    },
  })
  const statsCode = useReadFailure(statsQuery, statsFailure, onSessionFailure, ignoreFailure)
  const statsView = failureView(statsQuery, statsCode)
  const stats: StatsState = statsView.kind === 'ready' ? statsView.data : statsView

  const play = (uci: string) => {
    if (line === null) return
    const moves = [...line.moves.slice(0, cursor).map((move) => move.uci), uci]
    if (moves.length > 200) return
    window.location.hash = explorerHref({ from: route.from, moves })
  }

  const sans = line?.moves.map((move) => move.san) ?? []
  const whiteFirst = line === null || line.start.split(' ')[1] === 'w'
  const firstMove = line === null ? 1 : Number(line.start.split(' ')[5]) || 1
  const [noteEditing, setNoteEditing] = useState(false)
  const moving = line !== null && !noteEditing
  const toMove = fen === null ? null : fen.split(' ')[1] === 'w' ? 'White' : 'Black'

  return <div className={styles.explorer}>
    <Link className={styles.backLink} to="/openings">Back to Openings</Link>
    <div className={styles.workspace}>
      <div className={styles.boardColumn} data-active-board>
        {lineFailed && <p role="alert">This line could not be opened. <Link to={routePath(explorerHref({ from: null, moves: [] }))}>Start from the beginning</Link>.</p>}
        {fen !== null && <InteractiveChessBoard
          fen={fen}
          orientation={orientation}
          label={`Opening explorer: ${toMove} to move`}
          disabled={!moving}
          solution={null}
          initialLastMove={cursor > 0 ? line!.moves[cursor - 1].uci : null}
          onMove={(move) => { play(move) }}
          navigation={{
            atStart: !moving || cursor === 0,
            atEnd: !moving || cursor >= (line?.moves.length ?? 0),
            onStep: (step) => setCursor(step === 'start' ? 0 : step === 'back' ? cursor - 1
              : step === 'forward' ? cursor + 1 : line?.moves.length ?? 0),
          }}
        />}
        <div className={styles.boardControls}>
          <button type="button" onClick={() => setOrientation(orientation === 'white' ? 'black' : 'white')}>Flip Board</button>
        </div>
        <p className={panelStyles.muted}>{orientation === 'white' ? 'White' : 'Black'} at the bottom. {toMove !== null && `${toMove} to move.`}</p>
        {noteEditing && <p className={panelStyles.muted} role="status">Save or cancel the note to move to another position.</p>}
      </div>
      <div className={styles.sideColumn}>
        <section className={panelStyles.panel} aria-labelledby="line-title">
          <h2 id="line-title">Line</h2>
          {noteEditing
            ? <span className={styles.studyLink} aria-disabled="true">Study this variation</span>
            : <Link className={styles.studyLink} to={routePath(studyHref({ from: route.from, moves: line?.moves.slice(0, cursor).map((move) => move.uci) ?? route.moves }))}>
              Study this variation
            </Link>}
          {route.from === null && !noteEditing && line !== null &&
            <Link className={styles.studyLink} to={routePath(newRepertoireHref(line.moves.slice(0, cursor).map((move) => move.uci)))}>
              New repertoire from here
            </Link>}
          {sans.length === 0
            ? <p className={panelStyles.muted}>{route.from === null ? 'Starting position. Play a move on the board or choose one below.' : 'Saved position. Play a move on the board or choose one below.'}</p>
            : <ol className={styles.moveList}>
              {sans.map((san, index) => <li key={index}>
                <button type="button" aria-current={index + 1 === cursor ? 'step' : undefined} disabled={!moving} onClick={() => setCursor(index + 1)}>
                  {moveLabel(index, san, whiteFirst, firstMove)}
                </button>
              </li>)}
            </ol>}
        </section>
        <NotePanel fen={fen} onEditingChange={setNoteEditing} onSessionFailure={onSessionFailure} />
        <section className={panelStyles.panel} aria-labelledby="games-title">
          <h2 id="games-title">Games from this position</h2>
          <fieldset className={styles.choice}>
            <legend>Games from</legend>
            {(['masters', 'lichess', 'mine'] as const).map((value) => <label key={value}>
              <input type="radio" name="database" value={value} checked={database === value} onChange={() => setDatabase(value)} />
              {DATABASE_LABELS[value]}
            </label>)}
          </fieldset>
          {database === 'lichess' && <div className={styles.filters}>
            <fieldset className={styles.choice}>
              <legend>Speeds</legend>
              {SPEEDS.map((speed) => <label key={speed}>
                <input type="checkbox" checked={speeds.includes(speed)} onChange={() => setSpeeds(toggle(speeds, speed, SPEEDS))} />
                {SPEED_LABELS[speed]}
              </label>)}
            </fieldset>
            <fieldset className={styles.choice}>
              <legend>Rating groups</legend>
              {RATING_GROUPS.map((group) => <label key={group}>
                <input type="checkbox" checked={ratings.includes(group)} onChange={() => setRatings(toggle(ratings, group, RATING_GROUPS))} />
                {ratingLabel(group)}
              </label>)}
            </fieldset>
            <p className={panelStyles.muted}>With no speed or rating group chosen, all Lichess games count.</p>
          </div>}
          {database === 'mine' && <div className={styles.selects}>
            <label>Played as
              <select value={mineFilter.color} onChange={(event) => setMineFilter({ ...mineFilter, color: event.target.value as MyGamesFilter['color'] })}>
                <option value="">Either color</option><option value="white">White</option><option value="black">Black</option>
              </select>
            </label>
            <label>Speed
              <select value={mineFilter.speed} onChange={(event) => setMineFilter({ ...mineFilter, speed: event.target.value as MyGamesFilter['speed'] })}>
                <option value="">Any speed</option>
                {SPEEDS.map((speed) => <option key={speed} value={speed}>{SPEED_LABELS[speed]}</option>)}
              </select>
            </label>
            <label>Site
              <select value={mineFilter.source} onChange={(event) => setMineFilter({ ...mineFilter, source: event.target.value as MyGamesFilter['source'] })}>
                <option value="">Both sites</option><option value="lichess">Lichess</option><option value="chesscom">chess.com</option>
              </select>
            </label>
          </div>}
          <Statistics database={database} state={stats} canPlay={moving} onPlay={play} onRetry={() => void statsQuery.refetch()} />
        </section>
        <StudiesAtPosition fen={fen} onSessionFailure={onSessionFailure} />
      </div>
    </div>
  </div>
}

function toggle<T>(values: readonly T[], value: T, order: readonly T[]): T[] {
  const next = values.includes(value) ? values.filter((item) => item !== value) : [...values, value]
  return order.filter((item) => next.includes(item))
}

function Statistics({ database, state, canPlay, onPlay, onRetry }: {
  database: Database
  state: StatsState
  canPlay: boolean
  onPlay: (uci: string) => void
  onRetry: () => void
}) {
  if (state.kind === 'loading') return <p role="status">Loading {DATABASE_LABELS[database]} games…</p>
  if (state.kind === 'failed' && state.failure.kind === 'not_connected') return <NeedsPiece piece="lichess" />
  if (state.kind === 'failed') {
    const message = state.failure.kind === 'rate_limited'
      ? `Lichess asked Chess Tweek to slow down. Try again in ${state.failure.retryAfterSeconds} seconds. My games still works.`
      : state.failure.kind === 'lichess_unavailable'
        ? 'The Lichess explorer could not be reached. My games still works.'
        : state.failure.kind === 'invalid'
          ? 'This position could not be looked up.'
          : 'The statistics could not be loaded.'
    return <div className={panelStyles.notice} role="alert">
      <p>{message}</p>
      <button type="button" onClick={onRetry}>Try again</button>
    </div>
  }
  const data = state.data
  const total = games(data.results)
  return <div className={styles.statistics}>
    {state.kind === 'lichess' && state.data.opening !== null &&
      <p className={styles.opening}><span className={styles.technical}>{state.data.opening.eco}</span> {state.data.opening.name}</p>}
    {state.kind === 'lichess' && state.data.stale &&
      <p className={panelStyles.notice} role="status">Lichess could not be reached, so these are the results saved on {new Date(state.data.fetchedAt).toLocaleDateString()}.</p>}
    {total === 0
      ? <p>{database === 'mine' ? 'None of your stored games reached this position.' : `No ${DATABASE_LABELS[database]} games reached this position.`}</p>
      : <>
        <p className={styles.summary}>
          <span className={styles.technical}>{total.toLocaleString()}</span> games · White wins {percent(data.results.white, total)} · Draws {percent(data.results.draws, total)} · Black wins {percent(data.results.black, total)}
        </p>
        <MovesTable moves={data.moves} canPlay={canPlay} showRating={state.kind === 'lichess'} label={database === 'mine' ? 'Moves played in your games' : `Moves played in ${DATABASE_LABELS[database]} games`} onPlay={onPlay} />
      </>}
    {state.kind === 'lichess' && state.data.topGames.length > 0 && <div>
      <h3>Top games</h3>
      <ul className={styles.gameList}>
        {state.data.topGames.map((game) => <li key={game.id}>
          {player(game.white)} – {player(game.black)}
          <span className={styles.technical}>{game.winner === 'white' ? '1–0' : game.winner === 'black' ? '0–1' : '½–½'}</span>
          {game.year !== null && <span className={panelStyles.muted}>{game.year}</span>}
        </li>)}
      </ul>
    </div>}
    {state.kind === 'mine' && state.data.recentGames.length > 0 && <div>
      <h3>Your recent games here</h3>
      <ul className={styles.gameList}>
        {state.data.recentGames.map((game) => <li key={`${game.game.source}:${game.game.id}`}>
          <Link to={routePath(gameReviewHref(game.game))}>
            {game.ownerResult === 'win' ? 'Won' : game.ownerResult === 'loss' ? 'Lost' : 'Drew'} as {game.ownerColor} against {game.opponentName}{game.opponentRating === null ? '' : ` (${game.opponentRating})`}
          </Link>
          <span className={panelStyles.muted}>{SPEED_LABELS[game.speed]} · {game.game.source === 'lichess' ? 'Lichess' : 'chess.com'} · {new Date(game.playedAt).toLocaleDateString()}</span>
          {game.nextSan !== null && <span className={styles.technical}>Next: {game.nextSan}</span>}
        </li>)}
      </ul>
    </div>}
    {state.kind === 'lichess' && <p className={panelStyles.muted}>Statistics from the Lichess opening explorer, saved {new Date(state.data.fetchedAt).toLocaleString()}.</p>}
  </div>
}

function player(value: { name: string; rating: number | null; title: string | null }) {
  return `${value.title === null ? '' : `${value.title} `}${value.name}${value.rating === null ? '' : ` (${value.rating})`}`
}

function MovesTable({ moves, canPlay, showRating, label, onPlay }: {
  moves: ExplorerMove[]
  canPlay: boolean
  showRating: boolean
  label: string
  onPlay: (uci: string) => void
}) {
  return <table className={styles.moves}>
    <caption className={styles.visuallyHidden}>{label}</caption>
    <thead>
      <tr>
        <th scope="col">Move</th>
        <th scope="col">Games</th>
        <th scope="col">White / Draws / Black</th>
        {showRating && <th scope="col">Average rating</th>}
      </tr>
    </thead>
    <tbody>
      {moves.map((move) => <tr key={move.uci}>
        <th scope="row"><button type="button" aria-label={`Play ${move.san}`} disabled={!canPlay} onClick={() => onPlay(move.uci)}>{move.san}</button></th>
        <td className={styles.technical}>{games(move.results).toLocaleString()}</td>
        <td><ResultBar results={move.results} /></td>
        {showRating && <td className={styles.technical}>{move.averageRating ?? '—'}</td>}
      </tr>)}
    </tbody>
  </table>
}

function ResultBar({ results }: { results: Results }) {
  const total = games(results)
  const text = `${percent(results.white, total)} / ${percent(results.draws, total)} / ${percent(results.black, total)}`
  return <span className={styles.result}>
    <span className={styles.technical}>{text}</span>
    <span className={styles.bar} aria-hidden="true">
      <span className={styles.barWhite} style={{ flexGrow: results.white }} />
      <span className={styles.barDraw} style={{ flexGrow: results.draws }} />
      <span className={styles.barBlack} style={{ flexGrow: results.black }} />
    </span>
  </span>
}
