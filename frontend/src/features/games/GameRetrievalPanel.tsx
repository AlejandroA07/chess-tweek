import { SETTINGS } from '../../shared/ui/settingsRoute'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import { storeResult } from '../../shared/api/queryClient'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import styles from './GameRetrievalPanel.module.css'
import { CHESSCOM_USERNAME_QUERY, ChessComPlayerError, requestChessComUsername } from './chessComPlayer'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { sourceLabel } from './gameCatalog'
import {
  GameRetrievalError,
  MAX_NEW_GAMES,
  retrieveGames,
  type GameRetrievalFailure,
  type GameRetrievalResult,
  type RetrievalSite,
} from './gameRetrieval'

type SubmissionState =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'success'; result: GameRetrievalResult }
  | { kind: 'error'; failure: GameRetrievalFailure; retryAfterSeconds: number | null }

type PlayerState =
  | { kind: 'loading' }
  | { kind: 'ready'; username: string }
  | { kind: 'missing' }
  | { kind: 'unavailable' }

/**
 * Manual retrieval of finished games from one site. Lichess uses the connected account; chess.com
 * uses the username saved in Settings.
 */
/** Hands a lost Lichess session to the shell; true when the error was one. */
function sessionFailure(error: unknown, onSessionFailure: (failure: 'not_connected') => void) {
  if (error instanceof ChessComPlayerError && error.failure === 'not_connected') {
    onSessionFailure('not_connected')
    return true
  }
  return false
}

export function GameRetrievalPanel({
  site,
  lichessUsername,
  onClose,
  onComplete,
  onSessionFailure,
}: {
  site: RetrievalSite
  lichessUsername: string
  onClose: () => void
  onComplete: () => void
  onSessionFailure: (failure: 'not_connected') => void
}) {
  const siteName = sourceLabel(site)
  const title = `Get ${siteName} Games`
  // Chess.com offers every game since the newest stored one, which is the usual catch-up.
  const [mode, setMode] = useState<'new' | 'batch'>(site === 'chesscom' ? 'new' : 'batch')
  const newGames = site === 'chesscom' && mode === 'new'
  const [count, setCount] = useState('20')
  const [before, setBefore] = useState('')
  const [submission, setSubmission] = useState<SubmissionState>({ kind: 'idle' })
  const queryClient = useQueryClient()
  const stored = useQuery({
    queryKey: CHESSCOM_USERNAME_QUERY,
    queryFn: ({ signal }) => requestChessComUsername(signal),
    enabled: site === 'chesscom',
  })
  const lostSession = useReadFailure(stored, sessionFailure, onSessionFailure, ignoreFailure)
  const storedView = queryView(stored, lostSession === true)
  const player: PlayerState = site === 'lichess'
    ? { kind: 'ready', username: lichessUsername }
    : storedView.kind === 'ready'
      ? storedView.data === null ? { kind: 'missing' } : { kind: 'ready', username: storedView.data }
      : storedView.kind === 'error' ? { kind: 'unavailable' } : { kind: 'loading' }
  const request = useRef<AbortController | null>(null)
  const adminLink = useRef<HTMLAnchorElement | null>(null)
  const focusAdminLink = useRef(false)

  useEffect(() => () => request.current?.abort(), [])

  // The form disappears when the username turns out to be missing; keep focus on the next step.
  const playerKind = player.kind
  useEffect(() => {
    if (playerKind === 'missing' && focusAdminLink.current) {
      focusAdminLink.current = false
      adminLink.current?.focus()
    }
  }, [playerKind])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const parsedCount = Number(count)
    if (!newGames && (!Number.isSafeInteger(parsedCount) || parsedCount < 1 || parsedCount > 50)) return

    const controller = new AbortController()
    request.current?.abort()
    request.current = controller
    setSubmission({ kind: 'submitting' })

    try {
      const result = await retrieveGames(
        site,
        newGames ? { kind: 'new' } : { kind: 'batch', count: parsedCount, before: before || null },
        controller.signal,
      )
      setSubmission({ kind: 'success', result })
      onComplete()
    } catch (error: unknown) {
      if (error instanceof GameRetrievalError) {
        if (error.failure === 'not_connected') onSessionFailure(error.failure)
        if (error.failure === 'username_missing') {
          focusAdminLink.current = true
          await storeResult(queryClient, CHESSCOM_USERNAME_QUERY, null)
        }
        setSubmission({
          kind: 'error',
          failure: error.failure,
          retryAfterSeconds: error.retryAfterSeconds,
        })
      } else if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setSubmission({ kind: 'error', failure: 'unavailable', retryAfterSeconds: null })
      }
    } finally {
      if (request.current === controller) request.current = null
    }
  }

  return (
    <aside className={styles.panel} aria-labelledby="retrieval-panel-title">
      <header className={styles.header}>
        <div>
          <p>Manual retrieval</p>
          <h2 id="retrieval-panel-title">{title}</h2>
        </div>
        <button type="button" aria-label={`Close ${title}`} onClick={onClose}>Close</button>
      </header>

      {player.kind === 'loading' && <p className={styles.account}>Checking your chess.com username…</p>}
      {player.kind === 'missing' && (
        <div className={styles.account} role="status">
          <p>No chess.com username is saved for this account yet.</p>
          <p>
            <Link ref={adminLink} to={routePath(SETTINGS)} onClick={onClose}>Add your chess.com username in Settings</Link>, then come back
            to get games.
          </p>
        </div>
      )}
      {player.kind === 'unavailable' && (
        <div className={styles.account} role="alert">
          <p>Your chess.com username could not be read. Nothing was changed.</p>
          <div className={styles.actions}>
            <button type="button" onClick={() => void stored.refetch()}>Try again</button>
          </div>
        </div>
      )}
      {player.kind === 'ready' && (
        <>
          <p className={styles.account}>
            {site === 'lichess' ? 'Connected as' : 'Chess.com username'} <strong>{player.username}</strong>
          </p>
          <p className={styles.explanation}>
            Choose a finished-game batch. Retrieval never starts analysis.
            {site === 'chesscom' && ' Chess.com publishes games with a delay of up to a day, so a game you just finished may not appear yet. Only standard chess games are stored.'}
          </p>

          <form className={styles.form} onSubmit={(event) => void submit(event)}>
            {site === 'chesscom' && (
              <fieldset className={styles.modes}>
                <legend>What to get</legend>
                <label>
                  <input
                    type="radio"
                    name="retrieval-mode"
                    value="new"
                    checked={mode === 'new'}
                    autoFocus
                    onChange={() => setMode('new')}
                  />
                  <span>
                    New games since your newest stored game
                    <small>
                      Every Chess.com game that ended since then, oldest first, up to {MAX_NEW_GAMES} at a time.
                    </small>
                  </span>
                </label>
                <label>
                  <input
                    type="radio"
                    name="retrieval-mode"
                    value="batch"
                    checked={mode === 'batch'}
                    onChange={() => setMode('batch')}
                  />
                  <span>
                    A number of games
                    <small>The newest games, or an older batch before a date.</small>
                  </span>
                </label>
              </fieldset>
            )}

            {!newGames && (
              <>
                <label htmlFor="retrieval-count">Number of games</label>
                <input
                  id="retrieval-count"
                  type="number"
                  min="1"
                  max="50"
                  step="1"
                  required
                  autoFocus={site === 'lichess'}
                  value={count}
                  onChange={(event) => setCount(event.target.value)}
                />
                <small>1–50</small>

                <label htmlFor="retrieval-before">Games before</label>
                <input
                  id="retrieval-before"
                  type="date"
                  value={before}
                  onChange={(event) => setBefore(event.target.value)}
                />
                <small>Optional. Use this to retrieve an older batch.</small>
              </>
            )}

            <div className={styles.actions}>
              <button type="submit" disabled={submission.kind === 'submitting'}>
                {submission.kind !== 'submitting'
                  ? 'Get Games'
                  : newGames ? 'Receiving new games…' : `Receiving up to ${count} games…`}
              </button>
              <button type="button" onClick={onClose}>Cancel</button>
            </div>
          </form>
        </>
      )}

      <div className={styles.outcome} aria-live="polite">
        {submission.kind === 'success' && submission.result.mode === 'new' && (
          <p>{newGamesMessage(submission.result)}</p>
        )}
        {submission.kind === 'success' && submission.result.mode !== 'new' && (
          <p>
            Received {submission.result.received} {submission.result.received === 1 ? 'game' : 'games'} from {siteName}.
            {' '}{submission.result.created} new, {submission.result.updated} updated,{' '}
            {submission.result.unchanged} unchanged.
            {submission.result.rejected > 0 && ` ${submission.result.rejected} ${site === 'chesscom' ? 'games that are not standard chess or could not be read' : 'invalid games'} were skipped.`}
          </p>
        )}
        {submission.kind === 'error' && submission.failure !== 'username_missing' && (
          <p role="alert">{retrievalErrorMessage(siteName, submission)}</p>
        )}
      </div>
    </aside>
  )
}

function newGamesMessage(result: GameRetrievalResult) {
  // A run that stopped at its month limit without storing anything would only repeat itself.
  if (result.moreAvailable && result.created === 0) {
    return 'The two years of Chess.com games after your newest stored game hold no standard games,'
      + ' so getting new games again would read the same months. Choose A number of games to get your newest games instead.'
  }
  const stored = result.created === 0
    ? 'No new Chess.com games were found since your newest stored game.'
    : `Stored ${result.created} new Chess.com ${result.created === 1 ? 'game' : 'games'}.`
  const updated = result.updated > 0 ? ` ${result.updated} already stored ${result.updated === 1 ? 'game was' : 'games were'} updated.` : ''
  const skipped = result.rejected > 0
    ? ` ${result.rejected} ${result.rejected === 1 ? 'game that is' : 'games that are'} not standard chess or could not be read ${result.rejected === 1 ? 'was' : 'were'} skipped.`
    : ''
  const next = result.moreAvailable
    ? ' There are more new games: choose Get Games again to continue from here.'
    : result.created > 0 ? ' Your library is up to date.' : ''
  return stored + updated + skipped + next
}

function retrievalErrorMessage(
  siteName: string,
  submission: Extract<SubmissionState, { kind: 'error' }>,
) {
  if (submission.failure === 'rate_limited') {
    return `${siteName} asked us to wait ${submission.retryAfterSeconds ?? 60} seconds before trying again.`
  }
  if (submission.failure === 'busy') {
    return 'Another retrieval is already running. Wait for it to finish, then try again.'
  }
  if (submission.failure === 'not_connected') {
    return 'Your Lichess connection ended. Reconnect from Dashboard before trying again.'
  }
  if (submission.failure === 'no_stored_games') {
    return 'No Chess.com games are stored yet, so there is no newest game to start from. Choose A number of games for your first download.'
  }
  if (submission.failure === 'player_not_found') {
    return 'Chess.com has no player with this username. Check the username in Settings, then try again.'
  }
  return 'Games could not be retrieved. Your stored library was not changed. Try again.'
}
