import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Playthrough } from './Playthrough'
import styles from './Openings.module.css'
import { SAVED_PLAYTHROUGHS } from './gameLists'
import { failureView } from './queryView'
import { ignoreFailure, useReadFailure } from './useReadFailure'
import {
  deletePlaythrough,
  listPlaythroughs,
  openPlaythrough,
  StudyRequestError,
  type OpenedPlaythrough,
  type SavedPlaythroughSummary,
  type StudyFailure,
} from './openingExplorer'

type SessionFailure = 'not_connected' | 'session_unavailable'
type Load<T> = { kind: 'loading' } | { kind: 'ready'; data: T } | { kind: 'failed'; failure: StudyFailure }

/** The route of a saved playthrough, `#/openings/playthrough/{id}`. */
export function savedPlaythroughHref(id: number) {
  return `#/openings/playthrough/${id}`
}

/** The saved playthrough's id in `#/openings/playthrough/{id}`, or null for any other route. */
export function parseSavedPlaythroughRoute(hash: string): number | null {
  const match = /^#\/openings\/playthrough\/([1-9][0-9]{0,15})$/.exec(hash)
  if (match === null) return null
  const id = Number(match[1])
  return Number.isSafeInteger(id) ? id : null
}

/** Hands a lost session to the app; returns any other failure, or null for a cancelled request. */
function studyFailure(error: unknown, onSessionFailure: (failure: SessionFailure) => void): StudyFailure | null {
  if (error instanceof DOMException && error.name === 'AbortError') return null
  const failure: StudyFailure = error instanceof StudyRequestError ? error.failure : { kind: 'unavailable' }
  if (failure.kind === 'not_connected' || failure.kind === 'session_unavailable') {
    onSessionFailure(failure.kind)
    return null
  }
  return failure
}

const LIST_QUERY = ['playthroughs', 'list'] as const

/** A playthrough saved to Games, opened again where it ended, to look through or to continue. */
export function SavedPlaythroughPage({ id, onSessionFailure }: {
  id: number
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const opened = useQuery({ queryKey: ['playthroughs', id], queryFn: ({ signal }) => openPlaythrough(id, signal) })
  const failure = useReadFailure(opened.error, studyFailure, onSessionFailure, ignoreFailure)
  const state: Load<OpenedPlaythrough> = failureView(opened, failure)

  return <div className={styles.explorer}>
    <a className={styles.backLink} href={SAVED_PLAYTHROUGHS}>Back to Saved Playthroughs</a>
    {state.kind === 'loading' && <p role="status">Opening the saved playthrough…</p>}
    {state.kind === 'failed' && <div className={styles.notice} role="alert">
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
  const listFailure = useReadFailure(list.error, studyFailure, onSessionFailure, ignoreFailure)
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
      queryClient.setQueryData<SavedPlaythroughSummary[]>(LIST_QUERY, (current) =>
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

  return <section ref={panel} className={styles.panel} aria-label="Saved playthroughs" tabIndex={-1}>
    {state.kind === 'loading' && <p role="status">Loading saved playthroughs…</p>}
    {state.kind === 'failed' && <div className={styles.notice} role="alert">
      <p>The saved playthroughs could not be loaded.</p>
      <button type="button" onClick={() => void list.refetch()}>Try again</button>
    </div>}
    {state.kind === 'ready' && state.data.length === 0 && <p className={styles.muted}>
      No saved playthroughs yet. On a study page, press "Play from here", then "Save to Games".
    </p>}
    {state.kind === 'ready' && state.data.length > 0 && <ul className={styles.noteList}>
      {state.data.map((item) => <li key={item.id}>
        <a href={savedPlaythroughHref(item.id)}>{item.title ?? 'Playthrough'}</a>
        <span className={styles.muted}>{summaryText(item)}</span>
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
    {error !== null && <p className={styles.notice} role="alert">{error}</p>}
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
    `${item.plies} ${item.plies === 1 ? 'move' : 'moves'}`,
    labels.length === 0 ? 'no inaccuracy, mistake, or blunder' : labels.join(', '),
    `saved ${dateText(item.savedAt)}`,
  ].join(' · ')
}

function dateText(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}
