import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import sectionStyles from './AdminChessCom.module.css'
import styles from './SetupStatus.module.css'
import { CHESSCOM_USERNAME_QUERY, requestChessComUsername } from '../games/chessComPlayer'
import { ENGINE_QUERY, requestEngineStatus, type EngineStatus } from './engine'
import { CORPUS_QUERY, isActive, isStarter, requestCorpusStatus, type CorpusStatus } from '../puzzles/puzzleCorpus'

/** The Lichess connection as the shell knows it. */
export type LichessStatus =
  | { kind: 'checking' }
  | { kind: 'connected'; username: string }
  | { kind: 'disconnected' }
  | { kind: 'unavailable' }

/** Set up, missing, or not known yet (loading, or the check failed). */
type Mark = 'ready' | 'missing' | 'unknown'
type Row = { piece: string; mark: Mark; text: string }

/**
 * The status panel at the top of Settings (owner decision 22): one row per piece outside the
 * app, saying whether it is set up. It reads the same queries as the sections below it, so a
 * change made there shows here at once. Failed reads are left to those sections to report.
 */
export function SetupStatus({ lichess }: { lichess: LichessStatus }) {
  const chessCom = useQuery({
    queryKey: CHESSCOM_USERNAME_QUERY,
    queryFn: ({ signal }) => requestChessComUsername(signal),
  })
  const engine = useQuery({ queryKey: ENGINE_QUERY, queryFn: ({ signal }) => requestEngineStatus(signal) })
  const corpus = useQuery({ queryKey: CORPUS_QUERY, queryFn: ({ signal }) => requestCorpusStatus(signal) })

  const rows: Row[] = [
    { piece: 'Lichess', ...lichessRow(lichess) },
    { piece: 'Chess.com', ...loaded(chessCom, (username) => username === null
      ? { mark: 'missing', text: 'No username' }
      : { mark: 'ready', text: `Username ${username}` }) },
    { piece: 'Stockfish', ...loaded(engine, engineRow) },
    { piece: 'Puzzle library', ...loaded(corpus, corpusRow) },
  ]

  return (
    <section className={sectionStyles.panel} aria-labelledby="setup-status-title">
      <p className={sectionStyles.eyebrow}>Status</p>
      <h2 id="setup-status-title">What is set up</h2>
      <p className={sectionStyles.muted}>
        Each of these adds features. Without one, the features that need it say so.
      </p>
      <dl className={styles.rows}>
        {rows.map((row) => (
          <div key={row.piece} className={styles.row} data-mark={row.mark}>
            <dt>{row.piece}</dt>
            <dd>{row.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function lichessRow(lichess: LichessStatus): Omit<Row, 'piece'> {
  switch (lichess.kind) {
    case 'checking': return { mark: 'unknown', text: 'Checking…' }
    case 'connected': return { mark: 'ready', text: `Connected as ${lichess.username}` }
    case 'disconnected': return { mark: 'missing', text: 'Not connected' }
    case 'unavailable': return { mark: 'unknown', text: 'Lichess cannot be reached' }
  }
}

function engineRow(status: EngineStatus): Omit<Row, 'piece'> {
  if (status.browserStandsIn) return { mark: 'ready', text: 'Using the built-in Stockfish' }
  switch (status.state) {
    case 'ready': return { mark: 'ready', text: status.engineName === null ? 'Ready' : `Ready: ${status.engineName}` }
    case 'not_checked': return { mark: 'unknown', text: 'Not checked yet' }
    case 'not_installed': return { mark: 'missing', text: 'Not found' }
    default: return { mark: 'missing', text: 'Found, but not working' }
  }
}

function corpusRow(status: CorpusStatus): Omit<Row, 'piece'> {
  const running = status.latestImport !== null && isActive(status.latestImport.phase)
  if (isStarter(status.stored)) {
    return { mark: 'unknown', text: running ? 'Starter puzzles, downloading the rest…' : 'Starter puzzles only' }
  }
  if (status.stored !== null) {
    return { mark: 'ready', text: `Downloaded, snapshot of ${formatDate(status.stored.snapshotDate)}` }
  }
  if (running) {
    return { mark: 'unknown', text: 'Downloading…' }
  }
  return { mark: 'missing', text: 'Not downloaded' }
}

function loaded<T>(query: UseQueryResult<T>, row: (data: T) => Omit<Row, 'piece'>): Omit<Row, 'piece'> {
  if (query.isSuccess) return row(query.data)
  return query.isPending
    ? { mark: 'unknown', text: 'Checking…' }
    : { mark: 'unknown', text: 'Could not be checked' }
}

/** A snapshot's calendar date, such as "1 Nov 2026". */
function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${value}T00:00:00Z`))
}
