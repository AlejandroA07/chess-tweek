import { useCallback, useEffect, useRef, useState } from 'react'
import { Playthrough } from './Playthrough'
import styles from './Openings.module.css'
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
function useFailure(onSessionFailure: (failure: SessionFailure) => void) {
  return useCallback((error: unknown): StudyFailure | null => {
    if (error instanceof DOMException && error.name === 'AbortError') return null
    const failure: StudyFailure = error instanceof StudyRequestError ? error.failure : { kind: 'unavailable' }
    if (failure.kind === 'not_connected' || failure.kind === 'session_unavailable') {
      onSessionFailure(failure.kind)
      return null
    }
    return failure
  }, [onSessionFailure])
}

/** A playthrough saved to Games, opened again where it ended, to look through or to continue. */
export function SavedPlaythroughPage({ id, onSessionFailure }: {
  id: number
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [state, setState] = useState<Load<OpenedPlaythrough>>({ kind: 'loading' })
  const [retry, setRetry] = useState(0)
  const failed = useFailure(onSessionFailure)
  useEffect(() => {
    const controller = new AbortController()
    setState({ kind: 'loading' })
    openPlaythrough(id, controller.signal).then((data) => setState({ kind: 'ready', data }), (error: unknown) => {
      const failure = failed(error)
      if (failure !== null) setState({ kind: 'failed', failure })
    })
    return () => controller.abort()
  }, [id, retry, failed])

  return <div className={styles.explorer}>
    <a className={styles.backLink} href="#/games">Back to Games</a>
    {state.kind === 'loading' && <p role="status">Opening the saved playthrough…</p>}
    {state.kind === 'failed' && <div className={styles.notice} role="alert">
      <p>{state.failure.kind === 'playthrough_not_found'
        ? 'This playthrough is no longer saved in Games.'
        : 'The saved playthrough could not be opened.'}</p>
      {state.failure.kind !== 'playthrough_not_found' && <button type="button" onClick={() => setRetry(retry + 1)}>Try again</button>}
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
        onExit={() => { window.location.hash = '#/games' }}
        onSessionFailure={onSessionFailure}
      />
    </>}
  </div>
}

/** The Games page's list of saved playthroughs, each to open again or delete. */
export function SavedPlaythroughsPanel({ onSessionFailure }: { onSessionFailure: (failure: SessionFailure) => void }) {
  const [state, setState] = useState<Load<SavedPlaythroughSummary[]>>({ kind: 'loading' })
  const [retry, setRetry] = useState(0)
  const [confirming, setConfirming] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const failed = useFailure(onSessionFailure)

  useEffect(() => {
    const controller = new AbortController()
    listPlaythroughs(controller.signal).then((data) => setState({ kind: 'ready', data }), (failure: unknown) => {
      const known = failed(failure)
      if (known !== null) setState({ kind: 'failed', failure: known })
    })
    return () => controller.abort()
  }, [retry, failed])

  useEffect(() => {
    if (confirming !== null) keepRef.current?.focus()
  }, [confirming])

  const remove = async (id: number) => {
    setBusy(true)
    setError(null)
    try {
      await deletePlaythrough(id)
      setState((current) => current.kind === 'ready'
        ? { kind: 'ready', data: current.data.filter((item) => item.id !== id) }
        : current)
      setConfirming(null)
      heading.current?.focus()
    } catch (failure: unknown) {
      if (failed(failure) !== null) setError('The playthrough could not be deleted. Try again.')
      setConfirming(null)
    } finally {
      setBusy(false)
    }
  }

  return <section className={styles.panel} aria-labelledby="saved-playthroughs-title">
    <h2 id="saved-playthroughs-title" ref={heading} tabIndex={-1}>Saved playthroughs</h2>
    <p className={styles.muted}>
      Lines you played against Stockfish from a study position and saved. They keep Stockfish's verdicts, are not
      analyzed again, and do not count in your game statistics.
    </p>
    {state.kind === 'loading' && <p role="status">Loading saved playthroughs…</p>}
    {state.kind === 'failed' && <div className={styles.notice} role="alert">
      <p>The saved playthroughs could not be loaded.</p>
      <button type="button" onClick={() => setRetry(retry + 1)}>Try again</button>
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
