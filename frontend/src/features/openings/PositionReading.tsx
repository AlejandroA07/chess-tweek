// What there is to read about the position on the Explorer's board: the owner's studies, Wikibooks,
// and their note (docs/specs/explorer.md, "The page"). Each is one line until it is opened, and the
// panel fits either column beside the board.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { failureView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { NoteEditor, useNote } from './NotePanel'
import { addStudy, fetchWikibooks, studyFailure, type StudyMatches } from './openingExplorer'
import { LICHESS_STUDIES, StudyChapters, studyFailureText, useStudiesAt, WikibooksArticle, type OpenChapter } from './OpeningStudySources'
import styles from './PositionReading.module.css'

type SessionFailure = 'not_connected' | 'session_unavailable'
type OnSessionFailure = (failure: SessionFailure) => void

export function PositionReading({ ref, fen, moves, studies, givesAway, steppable, locked, onOpenChapter, onEditingChange, onSessionFailure }: {
  ref?: Ref<HTMLElement>
  /** The position on the board. */
  fen: string
  /** The moves to it from the normal starting position, or null when it was reached another way. */
  moves: string[] | null
  /** The Studies switch. */
  studies: boolean
  /** The author's next moves would give the answer away: the studies fold again at every position. */
  givesAway: boolean
  /** The board can show a chapter now. */
  steppable: boolean
  /** The position is about to change, so a note cannot be begun. */
  locked: boolean
  onOpenChapter: OpenChapter
  /** While a note is written the board must not move, or the text would lose its position. */
  onEditingChange: (editing: boolean) => void
  onSessionFailure: OnSessionFailure
}) {
  const line = moves === null || moves.length === 0 ? null : moves.join(',')
  return <section ref={ref} tabIndex={-1} className={styles.reading} aria-label="Studies and notes" data-reading>
    {studies && <Studies fen={fen} givesAway={givesAway} steppable={steppable} onOpenChapter={onOpenChapter} onSessionFailure={onSessionFailure} />}
    {/* The page belongs to its line: after another move it is asked for again. */}
    {moves !== null && line !== null && <Wikibooks key={line} moves={moves} onSessionFailure={onSessionFailure} />}
    <OwnNote fen={fen} locked={locked} onEditingChange={onEditingChange} onSessionFailure={onSessionFailure} />
  </section>
}

/** One line that opens what is under it. */
function Fold({ label, open, disabled = false, onToggle, buttonRef, children }: {
  label: string
  open: boolean
  disabled?: boolean
  onToggle: () => void
  buttonRef?: Ref<HTMLButtonElement>
  children: ReactNode
}) {
  const id = useId()
  return <div className={styles.fold}>
    <h3>
      <button ref={buttonRef} type="button" aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled} onClick={onToggle}>
        <span className={styles.arrow} aria-hidden="true" />
        {label}
      </button>
    </h3>
    {open && <div id={id} className={styles.content}>{children}</div>}
  </div>
}

function studiesLabel({ matches, chapterCount }: StudyMatches) {
  if (matches.length === 0) return 'Add a study'
  const count = new Set(matches.map((match) => match.study.id)).size
  // Only the first chapters are sent, so more studies can be among the rest.
  if (chapterCount > matches.length) return `${count} or more studies cover this position`
  return count === 1 ? '1 study covers this position' : `${count} studies cover this position`
}

function Studies({ fen, givesAway, steppable, onOpenChapter, onSessionFailure }: {
  fen: string
  givesAway: boolean
  steppable: boolean
  onOpenChapter: OpenChapter
  onSessionFailure: OnSessionFailure
}) {
  const { state } = useStudiesAt(fen, onSessionFailure)
  const [openedAt, setOpenedAt] = useState<string | null>(null)
  const open = openedAt !== null && (!givesAway || openedAt === fen)
  const label = state.kind === 'ready' ? studiesLabel(state.data) : state.kind === 'loading' ? 'Studies' : 'Your studies could not be searched'
  return <Fold label={label} open={open} onToggle={() => setOpenedAt(open ? null : fen)}>
    {!(state.kind === 'ready' && state.data.matches.length === 0) &&
      <StudyChapters fen={fen} stepping={{ disabled: !steppable, onOpen: onOpenChapter }} onSessionFailure={onSessionFailure} />}
    <AddStudy onSessionFailure={onSessionFailure} />
  </Fold>
}

function AddStudy({ onSessionFailure }: { onSessionFailure: OnSessionFailure }) {
  const queryClient = useQueryClient()
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; alert: boolean } | null>(null)
  const linkId = useId()
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || link.trim() === '') return
    setBusy(true)
    setMessage(null)
    try {
      const study = await addStudy(link.trim())
      setLink('')
      setMessage({ text: `${study.name} was saved. It shows at every position it covers.`, alert: false })
      void queryClient.invalidateQueries({ queryKey: ['studies'] })
    } catch (error: unknown) {
      const failure = studyFailure(error, onSessionFailure)
      if (failure !== null) setMessage({ text: studyFailureText(failure), alert: true })
    } finally {
      setBusy(false)
    }
  }
  return <form className={styles.form} onSubmit={(event) => void submit(event)}>
    <label htmlFor={linkId}>Add a study by its Lichess link</label>
    <div className={styles.row}>
      <input id={linkId} type="url" inputMode="url" value={link} maxLength={200} placeholder="https://lichess.org/study/…"
        onChange={(event) => setLink(event.target.value)} />
      <button type="submit" disabled={busy || link.trim() === ''}>{busy ? 'Adding…' : 'Add'}</button>
    </div>
    {message !== null && <p role={message.alert ? 'alert' : 'status'}>{message.text}</p>}
    <p><a href={LICHESS_STUDIES} target="_blank" rel="noreferrer">Find a study on Lichess</a></p>
  </form>
}

/** Fetched only on a click, and never by a switch (owner decision, 2026-12-27). */
function Wikibooks({ moves, onSessionFailure }: { moves: string[]; onSessionFailure: OnSessionFailure }) {
  const [open, setOpen] = useState(false)
  const query = useQuery({
    queryKey: ['wikibooks', moves],
    queryFn: ({ signal }) => fetchWikibooks({ from: null, moves }, signal),
    enabled: open,
    staleTime: Infinity,
  })
  const failure = useReadFailure(query, studyFailure, onSessionFailure, ignoreFailure)
  const state = failureView(query, failure)
  return <Fold label="Read about this opening on Wikibooks" open={open} onToggle={() => setOpen(!open)}>
    {state.kind === 'loading' && <p role="status">Looking for the Wikibooks page…</p>}
    {state.kind === 'failed' && <div role="alert">
      <p>{state.failure.kind === 'rate_limited'
        ? `Wikibooks asked Chess Tweek to slow down. Try again in ${state.failure.retryAfterSeconds} seconds.`
        : 'Wikibooks could not be reached.'}</p>
      <button type="button" onClick={() => void query.refetch()}>Try again</button>
    </div>}
    {state.kind === 'ready' && (state.data === null
      ? <p>Wikibooks has no page for this line.</p>
      : <WikibooksArticle page={state.data} moves={moves.length} />)}
  </Fold>
}

function OwnNote({ fen, locked, onEditingChange, onSessionFailure }: {
  fen: string
  locked: boolean
  onEditingChange: (editing: boolean) => void
  onSessionFailure: OnSessionFailure
}) {
  const { state } = useNote(fen, onSessionFailure)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const foldRef = useRef<HTMLButtonElement>(null)
  // The line cannot take the focus while it is disabled, so after writing it waits until it is not.
  const focusWaits = useRef(false)
  useEffect(() => {
    if (editing || !focusWaits.current) return
    focusWaits.current = false
    foldRef.current?.focus()
  }, [editing])
  const label = state.kind === 'failed' ? 'Your note could not be loaded'
    : state.kind === 'loading' ? 'Note'
    : state.note === null ? 'Add a note to this position' : 'You have a note here'
  // Folding would throw away what is being written.
  return <Fold label={label} open={open} disabled={editing} buttonRef={foldRef} onToggle={() => setOpen(!open)}>
    <NoteEditor
      fen={fen}
      locked={locked}
      onEditingChange={(next) => {
        setEditing(next)
        onEditingChange(next)
      }}
      onDone={() => {
        if (editing) focusWaits.current = true
        else foldRef.current?.focus()
      }}
      onSessionFailure={onSessionFailure}
    />
  </Fold>
}
