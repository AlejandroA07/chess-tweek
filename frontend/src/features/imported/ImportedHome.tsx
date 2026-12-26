// The Imported page: the import form and the owner's imports (docs/specs/imported-page.md).
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { routePath } from '../../shared/ui/routePath'
import panelStyles from '../../shared/ui/Panel.module.css'
import { createImport, IMPORT_LIST, loadImports, MAX_TEXT, MAX_TITLE, previewImport, type ImportPreview } from './importApi'
import { importHref } from './importedRoutes'
import { contentText, FILE_UNREADABLE, importFailureText, readImportFile, reportSessionFailure, skipText, TEXT_TOO_LONG, type SessionFailure } from './importText'
import styles from './Imported.module.css'

export function ImportedHome({ onSessionFailure }: { onSessionFailure: SessionFailure }) {
  return (
    <div className={styles.page}>
      <ImportForm onSessionFailure={onSessionFailure} />
      <ImportList onSessionFailure={onSessionFailure} />
    </div>
  )
}

function ImportForm({ onSessionFailure }: { onSessionFailure: SessionFailure }) {
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** What the text holds, shown only when part of it cannot be imported. */
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  /** The file whose text is in the box, until the text is changed. */
  const [fileName, setFileName] = useState<string | null>(null)
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const resultRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const textId = useId()

  const act = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (failure) {
      if (!reportSessionFailure(failure, onSessionFailure)) {
        setPreview(null)
        setError(importFailureText(failure, 'The text could not be imported. Nothing was stored.'))
      }
    } finally {
      setBusy(false)
    }
  }

  // The file is only read here; its text then goes the same way as pasted text.
  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    if (file === undefined) return
    // The button stays enabled: disabling it would drop the keyboard focus the picker just gave back.
    setError(null)
    try {
      const read = await readImportFile(file)
      if (read.kind === 'failed') {
        setError(read.reason)
        return
      }
      setText(read.text)
      setFileName(file.name)
      setPreview(null)
    } catch {
      setError(FILE_UNREADABLE)
    } finally {
      // Choosing the same file again, as after editing it, reads it again.
      input.value = ''
    }
  }

  const store = async () => {
    const id = await createImport(title.trim(), text)
    void navigate(routePath(importHref(id)))
  }

  // What cannot be read is shown first, so nothing is left out without the owner knowing.
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (text.length > MAX_TEXT) {
      setError(TEXT_TOO_LONG)
      return
    }
    void act(async () => {
      const found = await previewImport(text)
      if (found.skippedCount === 0 && found.games + found.positions > 0) {
        await store()
        return
      }
      setPreview(found)
      window.setTimeout(() => resultRef.current?.focus())
    })
  }

  return (
    <section className={panelStyles.panel} aria-labelledby="import-title">
      <h2 id="import-title">Import games or positions</h2>
      <form className={styles.form} onSubmit={submit}>
        <label htmlFor={titleId}>Title</label>
        <input id={titleId} value={title} maxLength={MAX_TITLE} required autoComplete="off"
          onChange={(event) => setTitle(event.target.value)} />
        <label htmlFor={textId}>PGN or FEN</label>
        <input ref={fileRef} type="file" hidden aria-label="File to import" accept=".pgn,.fen,.epd,.txt,text/plain"
          onChange={(event) => void chooseFile(event)} />
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => fileRef.current?.click()}>
          Choose file
        </button>
        <p role="status" className={panelStyles.muted}>
          {fileName === null ? 'Choose a text file, or paste the text below.' : `The text of ${fileName} is in the box below.`}
        </p>
        <textarea id={textId} value={text} rows={10} required spellCheck={false} aria-describedby={`${textId}-help`}
          onChange={(event) => {
            setText(event.target.value)
            setFileName(null)
            setPreview(null)
            setError(null)
          }} />
        <p id={`${textId}-help`} className={panelStyles.muted}>
          A PGN game becomes a game you can review. A PGN exercise, which starts from its own position, becomes a
          puzzle with its moves as the solution. Each FEN, on a line of its own, becomes a position
          to try moves on.
        </p>
        {error !== null && <p className={styles.error} role="alert">{error}</p>}
        {preview === null ? (
          <button type="submit" className={styles.primary} disabled={busy || title.trim() === '' || text.trim() === ''}>
            {busy ? 'Reading…' : 'Import'}
          </button>
        ) : (
          <div className={panelStyles.notice} ref={resultRef} tabIndex={-1} role="group" aria-label="What the text holds">
            <SkippedEntries preview={preview} />
            {preview.games + preview.positions > 0 && (
              <button type="button" disabled={busy || title.trim() === ''} onClick={() => void act(store)}>
                {busy ? 'Importing…' : `Import the ${contentText(preview.games, preview.positions)}`}
              </button>
            )}
          </div>
        )}
      </form>
    </section>
  )
}

function SkippedEntries({ preview }: { preview: ImportPreview }) {
  const { games, positions, skipped, skippedCount } = preview
  const more = skippedCount - skipped.length
  return (
    <>
      <p>
        <strong>{games + positions === 0
          ? 'Nothing in this text can be imported.'
          : `${contentText(games, positions)} can be imported, and ${skippedCount} cannot.`}</strong>
      </p>
      <ul className={styles.skipped}>
        {skipped.map((entry) => (
          <li key={entry.number}>Entry {entry.number}, {entry.label}: {skipText(entry.reason, entry.detail)}</li>
        ))}
        {more > 0 && <li>And {more} more.</li>}
      </ul>
    </>
  )
}

function ImportList({ onSessionFailure }: { onSessionFailure: SessionFailure }) {
  const query = useQuery({ queryKey: IMPORT_LIST, queryFn: ({ signal }) => loadImports(signal) })
  const lost = useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, lost === true)
  return (
    <section className={panelStyles.panel} aria-labelledby="imports-title">
      <h2 id="imports-title">Your imports</h2>
      {view.kind === 'loading' && <p role="status">Loading your imports…</p>}
      {view.kind === 'error' && (
        <div className={panelStyles.notice} role="alert">
          <p>Your imports could not be loaded.</p>
          <button type="button" onClick={() => void query.refetch()}>Try again</button>
        </div>
      )}
      {view.kind === 'ready' && view.data.length === 0 && <p className={panelStyles.muted}>Nothing imported yet.</p>}
      {view.kind === 'ready' && view.data.length > 0 && (
        <ul className={styles.list}>
          {view.data.map((item) => (
            <li key={item.id}>
              <Link to={routePath(importHref(item.id))}>{item.title}</Link>
              <span>
                {contentText(item.games, item.positions)}
                {item.positions > 0 && ` · ${item.done} of ${item.positions} positions done`}
                {` · imported ${new Date(item.createdAt).toLocaleDateString('en-GB')}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
