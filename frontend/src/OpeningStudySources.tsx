import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import styles from './Openings.module.css'
import studyStyles from './OpeningStudy.module.css'
import {
  addStudy,
  fetchSources,
  fetchStudiesAt,
  fetchWikibooks,
  removeStudy,
  StudyRequestError,
  type ExplorerRoute,
  type SavedStudy,
  type StudyFailure,
  type StudyMatch,
  type StudySources,
  type WikibooksPage,
} from './openingExplorer'

type SessionFailure = 'not_connected' | 'session_unavailable'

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

export function studyFailureText(failure: StudyFailure): string {
  switch (failure.kind) {
    case 'rate_limited':
      return `Lichess asked Chess Tweek to slow down. Try again in ${failure.retryAfterSeconds} seconds.`
    case 'study_not_found':
      return 'Lichess has no public study at that link.'
    case 'study_not_shareable':
      return 'The author of this study does not allow it to be downloaded.'
    case 'too_many_studies':
      return 'You keep the most studies Chess Tweek allows. Remove one to add another.'
    case 'study_empty':
      return 'This study has no chapter Chess Tweek can read.'
    case 'invalid':
      return 'That is not a Lichess study link. Paste a link like https://lichess.org/study/… or its 8-character id.'
    case 'lichess_unavailable':
      return 'Lichess could not be reached.'
    default:
      return 'The study could not be added.'
  }
}

type Busy = { kind: 'adding'; label: string } | { kind: 'removing'; id: string } | null

/**
 * The Studies panel of the Openings home page: the approved starter studies, adding a study by
 * link, and the account's saved studies with Refresh and Remove. Studies are downloaded only here.
 */
export function StudySourcesPanel({ onSessionFailure }: { onSessionFailure: (failure: SessionFailure) => void }) {
  const [sources, setSources] = useState<StudySources | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<{ text: string; alert: boolean } | null>(null)
  const [link, setLink] = useState('')
  const [confirming, setConfirming] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const failed = useFailure(onSessionFailure)
  const linkId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (confirming !== null) keepRef.current?.focus()
  }, [confirming])

  useEffect(() => {
    const controller = new AbortController()
    fetchSources(controller.signal).then((data) => {
      setSources(data)
      setLoadFailed(false)
    }, (error: unknown) => {
      if (failed(error) !== null) setLoadFailed(true)
    })
    return () => controller.abort()
  }, [failed, reload])

  /** Adds studies one at a time and stops at the first failure, saying which study failed. */
  const add = async (items: { link: string; name: string }[]) => {
    setMessage(null)
    let added = 0
    for (const item of items) {
      setBusy({ kind: 'adding', label: item.name })
      try {
        await addStudy(item.link)
        added++
      } catch (error: unknown) {
        const failure = failed(error)
        if (failure !== null) setMessage({ text: `${item.name}: ${studyFailureText(failure)}`, alert: true })
        break
      }
    }
    setBusy(null)
    if (added > 0) {
      setMessage((current) => current ?? { text: added === 1 ? 'The study was saved.' : `${added} studies were saved.`, alert: false })
      setLink('')
    }
    setReload((value) => value + 1)
    headingRef.current?.focus()
  }

  const remove = async (study: SavedStudy) => {
    setBusy({ kind: 'removing', id: study.id })
    setMessage(null)
    try {
      await removeStudy(study.id)
      setMessage({ text: `${study.name} was removed.`, alert: false })
    } catch (error: unknown) {
      const failure = failed(error)
      if (failure?.kind === 'study_not_found') setMessage({ text: `${study.name} was already removed.`, alert: false })
      else if (failure !== null) setMessage({ text: 'The study was not removed. Nothing has changed.', alert: true })
    }
    setBusy(null)
    setConfirming(null)
    setReload((value) => value + 1)
    headingRef.current?.focus()
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (link.trim() !== '') void add([{ link: link.trim(), name: 'That link' }])
  }

  const missing = sources?.starters.filter((starter) => !starter.added) ?? []
  const openings = [...new Set(sources?.starters.map((starter) => starter.opening) ?? [])]

  return <section className={styles.panel} aria-labelledby="studies-title">
    <h2 id="studies-title" ref={headingRef} tabIndex={-1}>Studies</h2>
    <p className={styles.muted}>Public Lichess studies, attached to the positions they cover on the study page. A study is downloaded only when you add or refresh it, and is kept on this computer. Each study belongs to its author; the link to Lichess is always shown.</p>
    {loadFailed && <p role="alert">The studies could not be loaded. Reload the page to try again.</p>}
    {sources === null && !loadFailed && <p role="status">Loading studies…</p>}
    {busy?.kind === 'adding' && <p role="status">Downloading {busy.label} from Lichess…</p>}
    {message !== null && <p role={message.alert ? 'alert' : 'status'} className={message.alert ? styles.notice : styles.muted}>{message.text}</p>}
    {sources !== null && <>
      <h3>Starter studies</h3>
      <p className={styles.muted}>Chosen for the London System and the Caro-Kann Defense.</p>
      {openings.map((opening) => <div key={opening}>
        <h4 className={studyStyles.subheading}>{opening}</h4>
        <ul className={styles.gameList}>
          {sources.starters.filter((starter) => starter.opening === opening).map((starter) => <li key={starter.id} className={studyStyles.gameRow}>
            <a href={starter.url} target="_blank" rel="noreferrer">{starter.name}</a>
            <span className={styles.muted}>by {starter.author}</span>
            {starter.added
              ? <span className={styles.sourceLabel}>Saved</span>
              : <button type="button" className={studyStyles.gameButton} disabled={busy !== null}
                aria-label={`Add ${starter.name}`}
                onClick={() => void add([{ link: starter.id, name: starter.name }])}>Add</button>}
          </li>)}
        </ul>
      </div>)}
      {missing.length > 1 && <button type="button" className={studyStyles.gameButton} disabled={busy !== null}
        onClick={() => void add(missing.map((starter) => ({ link: starter.id, name: starter.name })))}>
        Add all {missing.length} starter studies
      </button>}

      <h3>Add a study by link</h3>
      <form className={studyStyles.linkForm} onSubmit={submit}>
        <label htmlFor={linkId}>Lichess study link</label>
        <input id={linkId} type="url" inputMode="url" value={link} maxLength={200}
          placeholder="https://lichess.org/study/…" onChange={(event) => setLink(event.target.value)} />
        <button type="submit" className={studyStyles.gameButton} disabled={busy !== null || link.trim() === ''}>Add study</button>
      </form>

      <h3>Your studies</h3>
      {sources.studies.length === 0
        ? <p className={styles.muted}>No studies yet. Add a starter study or paste a link.</p>
        : <ul className={styles.gameList}>
          {sources.studies.map((study) => <li key={study.id} className={studyStyles.gameRow}>
            <a href={study.url} target="_blank" rel="noreferrer">{study.name}</a>
            <span className={styles.muted}>{study.author === null ? '' : `by ${study.author} · `}{study.chapters} {study.chapters === 1 ? 'chapter' : 'chapters'} · saved {new Date(study.fetchedAt).toLocaleDateString()}</span>
            {confirming === study.id
              ? <span className={styles.confirm} role="group" aria-label={`Remove ${study.name}`}>
                <span>Remove this study from Chess Tweek? You can add it again later.</span>
                <button type="button" ref={keepRef} onClick={() => setConfirming(null)}>Keep study</button>
                <button type="button" className={styles.dangerButton} disabled={busy !== null} onClick={() => void remove(study)}>Remove</button>
              </span>
              : <span className={studyStyles.actions}>
                <button type="button" className={studyStyles.gameButton} disabled={busy !== null}
                  aria-label={`Refresh ${study.name}`} onClick={() => void add([{ link: study.id, name: study.name }])}>Refresh</button>
                <button type="button" className={studyStyles.gameButton} disabled={busy !== null}
                  aria-label={`Remove ${study.name}`} onClick={() => setConfirming(study.id)}>Remove</button>
              </span>}
          </li>)}
        </ul>}
      <p className={styles.muted}>{sources.studies.length} of {sources.limit} studies.</p>
    </>}
  </section>
}

type Load<T> = { kind: 'loading' } | { kind: 'ready'; data: T } | { kind: 'failed'; failure: StudyFailure }

/** The saved chapters whose main line passes through the shown position; no network. */
export function StudiesAtPosition({ fen, disabled, onOpenChapter, onSessionFailure }: {
  fen: string | null
  disabled: boolean
  onOpenChapter: (match: StudyMatch) => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [state, setState] = useState<Load<StudyMatch[]>>({ kind: 'loading' })
  const failed = useFailure(onSessionFailure)

  useEffect(() => {
    if (fen === null) return
    const controller = new AbortController()
    setState({ kind: 'loading' })
    fetchStudiesAt(fen, controller.signal).then((data) => setState({ kind: 'ready', data }), (error: unknown) => {
      const failure = failed(error)
      if (failure !== null) setState({ kind: 'failed', failure })
    })
    return () => controller.abort()
  }, [fen, failed])

  return <section className={styles.panel} aria-labelledby="study-sources-title">
    <h2 id="study-sources-title">Studies at this position</h2>
    {fen === null && <p className={styles.muted}>Studies are shown once the board shows a position.</p>}
    {fen !== null && state.kind === 'loading' && <p role="status">Looking in your studies…</p>}
    {fen !== null && state.kind === 'failed' && <p role="alert">Your studies could not be searched.</p>}
    {fen !== null && state.kind === 'ready' && state.data.length === 0 && <p className={styles.muted}>
      None of your studies reaches this position. <a href="#/openings">Add studies on the Openings page</a>.
    </p>}
    {fen !== null && state.kind === 'ready' && state.data.length > 0 && <ul className={studyStyles.matches}>
      {state.data.map((match) => <li key={`${match.study.id}:${match.chapterIndex}`}>
        <p className={studyStyles.matchTitle}>
          <a href={match.chapterUrl} target="_blank" rel="noreferrer">{match.chapterName}</a>
          <span className={styles.muted}> in {match.study.name}{match.study.author === null ? '' : ` by ${match.study.author}`}</span>
        </p>
        {match.comment !== null && <p className={styles.noteText}>{match.comment}</p>}
        {match.next.length > 0 && <p className={styles.muted}>The chapter continues <span className={styles.technical}>{match.next.join(' ')}</span>.</p>}
        <button type="button" className={studyStyles.gameButton} disabled={disabled} onClick={() => onOpenChapter(match)}>
          Step through this chapter
        </button>
      </li>)}
    </ul>}
  </section>
}

/** The nearest Wikibooks page for the variation, fetched only when the owner asks. */
export function WikibooksPanel({ route, onSessionFailure }: {
  route: ExplorerRoute
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [state, setState] = useState<Load<WikibooksPage | null> | null>(null)
  const failed = useFailure(onSessionFailure)
  const fromStart = route.from === null

  const load = () => {
    setState({ kind: 'loading' })
    fetchWikibooks(route).then((data) => setState({ kind: 'ready', data }), (error: unknown) => {
      const failure = failed(error)
      if (failure !== null) setState({ kind: 'failed', failure })
    })
  }

  return <section className={styles.panel} aria-labelledby="wikibooks-title">
    <h2 id="wikibooks-title">Wikibooks</h2>
    {!fromStart && <p className={styles.muted}>Wikibooks pages follow lines from the starting position, so there is none for a saved position.</p>}
    {fromStart && state === null && <>
      <p className={styles.muted}>The "Chess Opening Theory" page for this line, or the nearest one before it. It is fetched from Wikibooks when you ask and saved for 30 days.</p>
      <button type="button" className={studyStyles.gameButton} onClick={load}>Load the Wikibooks page</button>
    </>}
    {state?.kind === 'loading' && <p role="status">Looking for the Wikibooks page…</p>}
    {state?.kind === 'failed' && <div className={styles.notice} role="alert">
      <p>{state.failure.kind === 'rate_limited'
        ? `Wikibooks asked Chess Tweek to slow down. Try again in ${state.failure.retryAfterSeconds} seconds.`
        : 'Wikibooks could not be reached.'}</p>
      <button type="button" onClick={load}>Try again</button>
    </div>}
    {state?.kind === 'ready' && state.data === null && <p className={styles.muted}>Wikibooks has no page for this line.</p>}
    {state?.kind === 'ready' && state.data !== null && <article>
      <p className={studyStyles.matchTitle}><a href={state.data.url} target="_blank" rel="noreferrer">{state.data.title.replace('Chess Opening Theory/', '')}</a></p>
      {state.data.plies < route.moves.length && <p className={styles.muted}>The nearest page covers the first {state.data.plies} of the line's {route.moves.length} moves.</p>}
      {state.data.stale && <p className={styles.notice} role="status">Wikibooks could not be reached, so this is the copy saved on {new Date(state.data.fetchedAt).toLocaleDateString()}.</p>}
      <div className={studyStyles.pageText}>{state.data.text === '' ? 'This page has no text yet.' : state.data.text}</div>
      <p className={styles.muted}>
        From Wikibooks, "Chess Opening Theory", by its contributors, under{' '}
        {state.data.license === 'CC BY-SA 4.0'
          ? <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">{state.data.license}</a>
          : state.data.license}
        . <a href={state.data.url} target="_blank" rel="noreferrer">Open on Wikibooks</a>.
      </p>
    </article>}
  </section>
}
