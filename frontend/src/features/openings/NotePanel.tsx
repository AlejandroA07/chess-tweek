// The owner's note at one position, shown on every board that studies openings. Moved from Openings.tsx.
import { useEffect, useId, useRef, useState } from 'react'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { failureView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import panelStyles from '../../shared/ui/Panel.module.css'
import { otherFailure } from './explorerNotes'
import { deleteNote, fetchNote, NOTE_LIMIT, NOTES_QUERY, saveNote, type Note } from './openingExplorer'
import styles from './Openings.module.css'

type SessionFailure = 'not_connected' | 'session_unavailable'

type NoteState =
  | { kind: 'loading' }
  | { kind: 'ready'; note: Note | null }
  | { kind: 'failed' }

type Props = {
  fen: string | null
  onEditingChange: (editing: boolean) => void
  onSessionFailure: (failure: SessionFailure) => void
}

/** The note at a position; every reader of the same position shares one request. */
export function useNote(fen: string | null, onSessionFailure: Props['onSessionFailure']): { state: NoteState; retry: () => void } {
  const query = useQuery({
    queryKey: [...NOTES_QUERY, 'at', fen],
    queryFn: fen === null ? skipToken : ({ signal }) => fetchNote(fen, signal),
  })
  const failure = useReadFailure(query, otherFailure, onSessionFailure, ignoreFailure)
  const view = failureView(query, failure)
  return {
    state: view.kind === 'ready' ? { kind: 'ready', note: view.data } : view.kind === 'failed' ? { kind: 'failed' } : view,
    retry: () => void query.refetch(),
  }
}

/** The note in a panel of its own, under its title. */
export function NotePanel(props: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  return <section className={panelStyles.panel} aria-labelledby="note-title">
    <h2 id="note-title" ref={headingRef} tabIndex={-1}>Note for this position</h2>
    <NoteEditor {...props} onDone={() => headingRef.current?.focus()} />
  </section>
}

/** The note itself: read, write, and delete it. {@code onDone} takes the focus once a change is saved. */
export function NoteEditor({ fen, locked = false, onEditingChange, onDone, onSessionFailure }: Props & {
  /** Writing cannot begin now, because the position on the board is about to change. */
  locked?: boolean
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const { state, retry } = useNote(fen, onSessionFailure)
  const [editing, setEditing] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const textId = useId()
  const editRef = useRef<HTMLTextAreaElement>(null)

  const isEditing = editing !== null
  useEffect(() => {
    if (isEditing) editRef.current?.focus()
    onEditingChange(isEditing)
  }, [isEditing, onEditingChange])

  const [shownFor, setShownFor] = useState(fen)
  if (shownFor !== fen) {
    // A status line, an open editor, and a pending confirmation belong to the position they
    // were opened for.
    setShownFor(fen)
    setMessage(null)
    setEditing(null)
    setConfirming(false)
  }

  const run = async (action: () => Promise<void>, success: string, failure: string) => {
    setBusy(true)
    setMessage(null)
    try {
      await action()
      setEditing(null)
      setConfirming(false)
      setMessage(success)
      void queryClient.invalidateQueries({ queryKey: NOTES_QUERY })
      onDone()
    } catch (error: unknown) {
      if (otherFailure(error, onSessionFailure) !== null) setMessage(failure)
    } finally {
      setBusy(false)
    }
  }

  const note = state.kind === 'ready' ? state.note : null

  return <>
    {message && <p role="status" className={panelStyles.muted}>{message}</p>}
    {state.kind === 'loading' && <p role="status">Loading the note…</p>}
    {state.kind === 'failed' && <div className={panelStyles.notice} role="alert">
      <p>The note could not be loaded.</p>
      <button type="button" onClick={() => retry()}>Try again</button>
    </div>}
    {state.kind === 'ready' && editing === null && <>
      {note === null && <p className={panelStyles.muted}>No note for this position.</p>}
      {note !== null && <article className={styles.note}>
        <p className={styles.noteText}>{note.text}</p>
      </article>}
      <div className={styles.noteActions}>
        <button type="button" disabled={locked} onClick={() => setEditing(note?.text ?? '')}>{note === null ? 'Add note' : 'Edit note'}</button>
        {note !== null && !confirming &&
          <button type="button" className={styles.textButton} onClick={() => setConfirming(true)}>Delete note</button>}
      </div>
      {confirming && <div className={styles.confirm} role="group" aria-label="Delete your note">
        <p>Delete your note at this position? It cannot be brought back.</p>
        <button type="button" autoFocus onClick={() => setConfirming(false)}>Keep note</button>
        <button type="button" className={styles.dangerButton} disabled={busy} onClick={() => void run(() => deleteNote(fen!), 'Your note was deleted.', 'The note was not deleted. Nothing has changed.')}>Delete note</button>
      </div>}
    </>}
    {editing !== null && <form className={styles.editor} onSubmit={(event) => {
      event.preventDefault()
      const text = editing
      void run(() => saveNote(fen!, text), text.trim() === '' ? 'The note was removed.' : 'Your note was saved.', 'The note was not saved. Nothing has changed.')
    }}>
      <label htmlFor={textId}>Your note</label>
      <textarea id={textId} ref={editRef} value={editing} maxLength={NOTE_LIMIT} rows={8}
        aria-describedby={`${textId}-help`} onChange={(event) => setEditing(event.target.value)} />
      <p id={`${textId}-help`} className={panelStyles.muted}>
        Up to {NOTE_LIMIT.toLocaleString()} characters ({editing.length.toLocaleString()} used). Line breaks are kept.
      </p>
      <div className={styles.noteActions}>
        <button type="submit" className={styles.primaryButton} disabled={busy}>{busy ? 'Saving…' : 'Save note'}</button>
        <button type="button" onClick={() => setEditing(null)} disabled={busy}>Cancel</button>
      </div>
    </form>}
  </>
}
