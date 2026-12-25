// One import: its package of positions and its games.
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { failureView } from '../../shared/api/queryView'
import { storeResult } from '../../shared/api/queryClient'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { routePath } from '../../shared/ui/routePath'
import panelStyles from '../../shared/ui/Panel.module.css'
import { gameReviewHref } from '../games/gameRef'
import { deleteImport, importKey, ImportRequestError, loadImport, restartImport, type ImportDetail } from './importApi'
import { IMPORTED, positionHref } from './importedRoutes'
import { gameFacts, importFailureText, nextToDo, playerText, PROGRESS_TEXT, progressText, reportSessionFailure, type SessionFailure } from './importText'
import { PositionPlayer } from './PositionPlayer'
import styles from './Imported.module.css'

/** Why an import cannot be shown; null for a lost session, which the shell takes over. */
function importFailure(error: unknown, onSessionFailure: SessionFailure): 'not_found' | 'unavailable' | null {
  if (reportSessionFailure(error, onSessionFailure)) return null
  return error instanceof ImportRequestError && error.code === 'not_found' ? 'not_found' : 'unavailable'
}

/** The import, or one position of it on the board when `number` is given. */
export function ImportView({ importId, number, onSessionFailure }: {
  importId: number
  number: number | null
  onSessionFailure: SessionFailure
}) {
  const query = useQuery({ queryKey: importKey(importId), queryFn: ({ signal }) => loadImport(importId, signal) })
  const failure = useReadFailure(query, importFailure, onSessionFailure, ignoreFailure)
  const view = failureView(query, failure)

  if (view.kind === 'loading') return <p role="status">Loading the import…</p>
  const missing = view.kind === 'ready' && number !== null && number > view.data.positions.length
  if (view.kind === 'failed' || missing) {
    const gone = missing || (view.kind === 'failed' && view.failure === 'not_found')
    return (
      <div className={panelStyles.notice} role="alert">
        <p>{gone ? 'This is not stored. It may have been deleted, or the link is wrong.' : 'The import could not be loaded.'}</p>
        {!gone && <button type="button" onClick={() => void query.refetch()}>Try again</button>}
        <p><Link to={routePath(IMPORTED)}>Back to Imported</Link></p>
      </div>
    )
  }
  return number === null
    ? <ImportOverview detail={view.data} onSessionFailure={onSessionFailure} />
    : <PositionPlayer detail={view.data} number={number} onSessionFailure={onSessionFailure} />
}

function ImportOverview({ detail, onSessionFailure }: { detail: ImportDetail; onSessionFailure: SessionFailure }) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.backLink} to={routePath(IMPORTED)}>Back to Imported</Link>
        <h2>{detail.title}</h2>
      </header>
      {detail.positions.length > 0 && <Package detail={detail} onSessionFailure={onSessionFailure} />}
      {detail.games.length > 0 && (
        <section className={panelStyles.panel} aria-labelledby="import-games-title">
          <h2 id="import-games-title">Games</h2>
          <ul className={styles.list}>
            {detail.games.map((game) => (
              <li key={game.gameId}>
                <Link to={routePath(gameReviewHref({ source: 'import', id: game.gameId }))}>
                  {playerText(game.white, game.whiteRating)} – {playerText(game.black, game.blackRating)}
                </Link>
                <span>{gameFacts(game)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <DeleteImport detail={detail} onSessionFailure={onSessionFailure} />
    </div>
  )
}

function Package({ detail, onSessionFailure }: { detail: ImportDetail; onSessionFailure: SessionFailure }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const client = useQueryClient()
  const startRef = useRef<HTMLAnchorElement>(null)
  const next = nextToDo(detail.positions)
  const started = detail.positions.some((position) => position.progress !== null)

  const restart = async () => {
    setBusy(true)
    setError(null)
    try {
      await restartImport(detail.id)
      await storeResult<ImportDetail>(client, importKey(detail.id), (current) => current === undefined ? current : {
        ...current,
        positions: current.positions.map((position) => ({ ...position, progress: null })),
      })
      startRef.current?.focus()
    } catch (failure) {
      if (!reportSessionFailure(failure, onSessionFailure)) {
        setError(importFailureText(failure, 'The positions could not be restarted. Nothing has changed.'))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={panelStyles.panel} aria-labelledby="import-positions-title">
      <h2 id="import-positions-title">Positions</h2>
      <p>{progressText(detail)}</p>
      <div className={styles.actions}>
        <Link ref={startRef} className={styles.primary} to={routePath(positionHref(detail.id, next?.number ?? 1))}>
          {next === null ? 'Go through them again' : started ? 'Continue' : 'Start'}
        </Link>
        {started && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void restart()}>Restart</button>}
      </div>
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
      <ol className={styles.numbers} aria-label="All positions">
        {detail.positions.map((position) => {
          const state = position.progress === null ? 'to do' : PROGRESS_TEXT[position.progress]
          const name = position.name === null ? '' : `, ${position.name}`
          return (
            <li key={position.number}>
              <Link to={routePath(positionHref(detail.id, position.number))} data-progress={position.progress ?? undefined}
                aria-label={`Position ${position.number}${name}, ${state}`} title={`${position.name ?? `Position ${position.number}`}: ${state}`}>
                {position.number}
              </Link>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function DeleteImport({ detail, onSessionFailure }: { detail: ImportDetail; onSessionFailure: SessionFailure }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()
  const client = useQueryClient()

  // The confirmation takes focus at its safest control; closing it returns focus to Delete.
  const wasConfirming = useRef(false)
  useEffect(() => {
    if (confirming) keepRef.current?.focus()
    else if (wasConfirming.current) deleteRef.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      await deleteImport(detail.id)
    } catch (failure) {
      // An import that is already gone is as deleted as the owner asked.
      if (!(failure instanceof ImportRequestError && failure.code === 'not_found')) {
        if (!reportSessionFailure(failure, onSessionFailure)) {
          setError(importFailureText(failure, 'The import could not be deleted. Nothing has changed.'))
        }
        setBusy(false)
        setConfirming(false)
        return
      }
    }
    await navigate(routePath(IMPORTED), { replace: true })
    client.removeQueries({ queryKey: importKey(detail.id) })
  }

  return (
    <div className={styles.delete}>
      {confirming ? (
        <div className={panelStyles.notice} role="group" aria-labelledby="delete-import-text">
          <p id="delete-import-text">
            <strong>Delete {detail.title}?</strong> This deletes everything in it for good: its positions with your
            progress, and its games with their analysis and puzzles. To have it back, import the text again.
          </p>
          <div className={styles.actions}>
            <button ref={keepRef} type="button" disabled={busy} onClick={() => setConfirming(false)}>Keep it</button>
            <button type="button" className={styles.danger} disabled={busy} onClick={() => void remove()}>Delete import</button>
          </div>
        </div>
      ) : (
        <button ref={deleteRef} type="button" className={styles.secondary} onClick={() => {
          setError(null)
          setConfirming(true)
        }}>Delete import</button>
      )}
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
    </div>
  )
}
