import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import { movesText } from '../../shared/chess/moveCount'
import { storeResult } from '../../shared/api/queryClient'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Playthrough } from './Playthrough'
import styles from './Openings.module.css'
import panelStyles from '../../shared/ui/Panel.module.css'
import { SAVED_PLAYTHROUGHS } from '../games/gameLists'
import { savedPlaythroughHref } from './openingsRoutes'

export { parseSavedPlaythroughRoute, savedPlaythroughHref } from './openingsRoutes'
import { failureView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import {
  deletePlaythrough,
  listPlaythroughs,
  openPlaythrough,
  studyFailure,
  type OpenedPlaythrough,
  type SavedPlaythroughSummary,
  type StudyFailure,
} from './openingExplorer'

type SessionFailure = 'not_connected' | 'session_unavailable'
type Load<T> = { kind: 'loading' } | { kind: 'ready'; data: T } | { kind: 'failed'; failure: StudyFailure }

const LIST_QUERY = ['playthroughs', 'list'] as const

/** A playthrough saved to Games, opened again where it ended, to look through or to continue. */
export function SavedPlaythroughPage({ id, onSessionFailure }: {
  id: number
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const opened = useQuery({ queryKey: ['playthroughs', id], queryFn: ({ signal }) => openPlaythrough(id, signal) })
  const failure = useReadFailure(opened, studyFailure, onSessionFailure, ignoreFailure)
  const state: Load<OpenedPlaythrough> = failureView(opened, failure)

  return <div className={styles.explorer}>
    <Link className={styles.backLink} to={routePath(SAVED_PLAYTHROUGHS)}>Back to Saved Playthroughs</Link>
    {state.kind === 'loading' && <p role="status">Opening the saved playthrough…</p>}
    {state.kind === 'failed' && <div className={panelStyles.notice} role="alert">
      <p>{state.failure.kind === 'playthrough_not_found'
        ? 'This playthrough is no longer saved in Games.'
        : 'The saved playthrough could not be opened.'}</p>
      {state.failure.kind !== 'playthrough_not_found' && <button type="button" onClick={() => void opened.refetch()}>Try again</button>}
    </div>}
    {state.kind === 'ready' && <>
      <section className={styles.intro} aria-labelledby="saved-playthrough-title">
        <p className={styles.eyebrow}>Saved playthrough</p>
        <h2 id="saved-playthrough-title">{state.data.playthrough.title ?? 'Playthrough'}</h2>
        <p>{summaryText(state.data.playthrough)}</p>
      </section>
      <Playthrough
        key={state.data.playthrough.id}
        startFen={state.data.playthrough.startFen}
        ownerSide={state.data.playthrough.ownerSide}
        title={state.data.playthrough.title}
        saved={{ id: state.data.playthrough.id, moves: state.data.moves }}
        onExit={() => { window.location.hash = SAVED_PLAYTHROUGHS }}
        onSessionFailure={onSessionFailure}
      />
    </>}
  </div>
}

/** The Saved Playthroughs page's list, each to open again or delete. The page title names it. */
export function SavedPlaythroughsPanel({ onSessionFailure }: { onSessionFailure: (failure: SessionFailure) => void }) {
  const queryClient = useQueryClient()
  const list = useQuery({ queryKey: LIST_QUERY, queryFn: ({ signal }) => listPlaythroughs(signal) })
  const listFailure = useReadFailure(list, studyFailure, onSessionFailure, ignoreFailure)
  const state: Load<SavedPlaythroughSummary[]> = failureView(list, listFailure)
  const [confirming, setConfirming] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const panel = useRef<HTMLElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (confirming !== null) keepRef.current?.focus()
  }, [confirming])

  const remove = async (id: number) => {
    setBusy(true)
    setError(null)
    try {
      await deletePlaythrough(id)
      await storeResult<SavedPlaythroughSummary[]>(queryClient, LIST_QUERY, (current) =>
        current?.filter((item) => item.id !== id))
      setConfirming(null)
      panel.current?.focus()
    } catch (failure: unknown) {
      if (studyFailure(failure, onSessionFailure) !== null) setError('The playthrough could not be deleted. Try again.')
      setConfirming(null)
    } finally {
      setBusy(false)
    }
  }

  return <section ref={panel} className={panelStyles.panel} aria-label="Saved playthroughs" tabIndex={-1}>
    {state.kind === 'loading' && <p role="status">Loading saved playthroughs…</p>}
    {state.kind === 'failed' && <div className={panelStyles.notice} role="alert">
      <p>The saved playthroughs could not be loaded.</p>
      <button type="button" onClick={() => void list.refetch()}>Try again</button>
    </div>}
    {state.kind === 'ready' && state.data.length === 0 && <p className={panelStyles.muted}>
      No saved playthroughs yet. On a study page, press "Play from here", then "Save to Games".
    </p>}
    {state.kind === 'ready' && state.data.length > 0 && <ul className={styles.noteList}>
      {state.data.map((item) => <li key={item.id}>
        <Link to={routePath(savedPlaythroughHref(item.id))}>{item.title ?? 'Playthrough'}</Link>
        <span className={panelStyles.muted}>{summaryText(item)}</span>
        {confirming === item.id
          ? <div className={styles.confirm} role="group" aria-labelledby={`delete-playthrough-${item.id}`}>
            <p id={`delete-playthrough-${item.id}`}><strong>Delete this playthrough?</strong> It cannot be restored.</p>
            <button ref={keepRef} type="button" disabled={busy} onClick={() => setConfirming(null)}>Keep playthrough</button>
            <button type="button" className={styles.dangerButton} disabled={busy} onClick={() => void remove(item.id)}>Delete</button>
          </div>
          : <div className={styles.noteActions}>
            <button type="button" className={styles.textButton} aria-label={`Delete ${item.title ?? 'playthrough'} saved ${dateText(item.savedAt)}`}
              onClick={() => setConfirming(item.id)}>Delete</button>
          </div>}
      </li>)}
    </ul>}
    {error !== null && <p className={panelStyles.notice} role="alert">{error}</p>}
  </section>
}

function summaryText(item: SavedPlaythroughSummary) {
  const labels = [
    item.inaccuracies > 0 ? `${item.inaccuracies} ${item.inaccuracies === 1 ? 'inaccuracy' : 'inaccuracies'}` : null,
    item.mistakes > 0 ? `${item.mistakes} ${item.mistakes === 1 ? 'mistake' : 'mistakes'}` : null,
    item.blunders > 0 ? `${item.blunders} ${item.blunders === 1 ? 'blunder' : 'blunders'}` : null,
  ].filter((part) => part !== null)
  return [
    `You played ${item.ownerSide === 'white' ? 'White' : 'Black'}`,
    movesText(item.plies),
    labels.length === 0 ? 'no inaccuracy, mistake, or blunder' : labels.join(', '),
    `saved ${dateText(item.savedAt)}`,
  ].join(' · ')
}

function dateText(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}
