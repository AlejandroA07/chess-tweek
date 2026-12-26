import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { skipToken, useQuery } from '@tanstack/react-query'
import styles from './Openings.module.css'
import panelStyles from '../../shared/ui/Panel.module.css'
import { failureView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import studyStyles from './OpeningStudy.module.css'
import { sideLineLabel } from './studyText'
import {
  addStudy,
  fetchSources,
  fetchStudiesAt,
  fetchWikibooks,
  removeStudy,
  studyFailure,
  type ExplorerRoute,
  type SavedStudy,
  type StudyFailure,
  type StudyMatch,
  type StudyMatches,
  type StudySideLine,
  type StudySources,
  type WikibooksPage,
} from './openingExplorer'

type SessionFailure = 'not_connected' | 'session_unavailable'

/** Hands a lost session to the app; returns any other failure, or null for a cancelled request. */
function useFailure(onSessionFailure: (failure: SessionFailure) => void) {
  return useCallback((error: unknown) => studyFailure(error, onSessionFailure), [onSessionFailure])
}

export function studyFailureText(failure: StudyFailure): string {
  switch (failure.kind) {
    case 'rate_limited':
      return `Lichess asked Chess Tweek to slow down. Try again in ${failure.retryAfterSeconds} ${failure.retryAfterSeconds === 1 ? 'second' : 'seconds'}.`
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

type Busy =
  | { kind: 'adding'; label: string }
  | { kind: 'waiting'; label: string; seconds: number; total: number }
  | { kind: 'removing'; id: string }
  | null

/** The gap between two downloads of one batch, so Lichess is not asked too often. */
export const STUDY_PAUSE_MS = 1_500
/** How many times one study waits out a Lichess rate limit before the batch stops. */
export const STUDY_MAX_WAITS = 3

function sleep(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds))
}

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
  const panelRef = useRef<HTMLElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const mounted = useRef(true)
  const stopped = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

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

  const going = () => mounted.current && !stopped.current

  /** Counts down a Lichess rate-limit wait; false when the panel was left or adding was stopped. */
  const waitFor = async (label: string, seconds: number) => {
    for (let left = seconds; left > 0; left--) {
      if (!going()) return false
      setBusy({ kind: 'waiting', label, seconds: left, total: seconds })
      await sleep(1_000)
    }
    return going()
  }

  /**
   * Adds studies one at a time with a short gap between downloads. When Lichess asks for a pause,
   * it waits and tries the same study again, up to {@link STUDY_MAX_WAITS} times; any other
   * failure stops the batch and names the study.
   */
  const add = async (items: { link: string; name: string }[]) => {
    setMessage(null)
    stopped.current = false
    let added = 0
    batch: for (const [index, item] of items.entries()) {
      setBusy({ kind: 'adding', label: item.name })
      if (index > 0) await sleep(STUDY_PAUSE_MS)
      for (let waits = 0; ; waits++) {
        if (!going()) break batch
        setBusy({ kind: 'adding', label: item.name })
        try {
          await addStudy(item.link)
          added++
          break
        } catch (error: unknown) {
          const failure = failed(error)
          if (failure?.kind === 'rate_limited' && waits < STUDY_MAX_WAITS) {
            if (!await waitFor(item.name, failure.retryAfterSeconds)) break batch
            continue
          }
          if (failure !== null) setMessage({ text: `${item.name}: ${studyFailureText(failure)}`, alert: true })
          break batch
        }
      }
    }
    if (!mounted.current) return
    setBusy(null)
    const saved = added === 1 ? 'The study was saved.' : `${added} studies were saved.`
    if (stopped.current) {
      setMessage({ text: `Adding was stopped. ${added === 0 ? 'No study was saved.' : saved}`, alert: false })
    } else if (added > 0) {
      setMessage((current) => current ?? { text: saved, alert: false })
      setLink('')
    }
    setReload((value) => value + 1)
    panelRef.current?.focus()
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
    panelRef.current?.focus()
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (link.trim() !== '') void add([{ link: link.trim(), name: 'That link' }])
  }

  // Saved before side lines were kept (docs/specs/study-side-lines.md): a new download adds them.
  const outdated = sources?.studies.filter((study) => study.sideLines === null) ?? []
  const missing = sources?.starters.filter((starter) => !starter.added) ?? []
  const openings = [...new Set(sources?.starters.map((starter) => starter.opening) ?? [])]

  // The page title names it; the panel takes focus after a batch or a removal.
  return <section className={panelStyles.panel} aria-labelledby="studies-title" ref={panelRef} tabIndex={-1}>
    {/* Hidden: the page title already says Studies, and the outline should not skip a level. */}
    <h2 id="studies-title" className={styles.visuallyHidden}>Studies</h2>
    {loadFailed && <div className={panelStyles.notice} role="alert">
      <p>The studies could not be loaded.</p>
      <button type="button" onClick={() => {
        setLoadFailed(false)
        setReload((value) => value + 1)
      }}>Try again</button>
    </div>}
    {sources === null && !loadFailed && <p role="status">Loading studies…</p>}
    {busy?.kind === 'adding' && <p role="status">Downloading {busy.label} from Lichess…</p>}
    {busy?.kind === 'waiting' && <>
      {/* Announced once; the countdown below changes every second and is not read out. */}
      <p role="status">Lichess asked for a pause. Continuing with {busy.label} in about {busy.total} seconds.</p>
      <p className={panelStyles.muted} aria-hidden="true">{busy.seconds} {busy.seconds === 1 ? 'second' : 'seconds'} left</p>
    </>}
    {(busy?.kind === 'adding' || busy?.kind === 'waiting') &&
      <button type="button" className={studyStyles.gameButton} onClick={() => { stopped.current = true }}>Stop adding</button>}
    {message !== null && <p role={message.alert ? 'alert' : 'status'} className={message.alert ? panelStyles.notice : panelStyles.muted}>{message.text}</p>}
    {sources !== null && <>
      <h3>Starter studies</h3>
      <p className={panelStyles.muted}>Chosen for the London System and the Caro-Kann Defense.</p>
      {openings.map((opening) => <div key={opening}>
        <h4 className={studyStyles.subheading}>{opening}</h4>
        <ul className={styles.gameList}>
          {sources.starters.filter((starter) => starter.opening === opening).map((starter) => <li key={starter.id} className={studyStyles.gameRow}>
            <a href={starter.url} target="_blank" rel="noreferrer">{starter.name}</a>
            <span className={panelStyles.muted}>by {starter.author}</span>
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
        ? <p className={panelStyles.muted}>No studies yet. Add a starter study or paste a link.</p>
        : <>
          {outdated.length > 0 && <div className={panelStyles.notice}>
            <p>{outdated.length === 1 ? '1 study was' : `${outdated.length} studies were`} saved without side lines. Download {outdated.length === 1 ? 'it' : 'them'} again to add them.</p>
            <button type="button" disabled={busy !== null}
              onClick={() => void add(outdated.map((study) => ({ link: study.id, name: study.name })))}>
              Download {outdated.length === 1 ? 'the study' : `${outdated.length} studies`} again
            </button>
          </div>}
          <ul className={styles.gameList}>
          {sources.studies.map((study) => <li key={study.id} className={studyStyles.gameRow}>
            <a href={study.url} target="_blank" rel="noreferrer">{study.name}</a>
            <span className={panelStyles.muted}>{study.author === null ? '' : `by ${study.author} · `}{study.chapters} {study.chapters === 1 ? 'chapter' : 'chapters'} · {study.sideLines === null ? 'no side lines yet' : sideLinesText(study.sideLines)} · saved {new Date(study.fetchedAt).toLocaleDateString()}</span>
            {study.sideLinesLeftOut > 0 && <span className={panelStyles.muted}>
              This study has more side lines than Chess Tweek keeps, so {sideLinesText(study.sideLinesLeftOut)} {study.sideLinesLeftOut === 1 ? 'was' : 'were'} left out.
            </span>}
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
          </ul>
        </>}
      <p className={panelStyles.muted}>{sources.studies.length} of {sources.limit} studies.</p>
    </>}
  </section>
}

type Load<T> = { kind: 'loading' } | { kind: 'ready'; data: T } | { kind: 'failed'; failure: StudyFailure }

function sideLinesText(count: number) {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'side line' : 'side lines'}`
}

/** Opens one line of a chapter: the main line for 0, otherwise that side line; {@code ply} is the shown position. */
export type OpenChapter = (match: StudyMatch, line: number, ply: number) => void

type AtPosition = {
  fen: string | null
  onSessionFailure: (failure: SessionFailure) => void
  /** Steps through a line on the page's board; left out where the board belongs to something else. */
  stepping?: { disabled: boolean; onOpen: OpenChapter }
}

/** The saved chapters with a line through the shown position; no network. */
export function StudiesAtPosition(props: AtPosition) {
  return <section className={panelStyles.panel} aria-labelledby="study-sources-title">
    <h2 id="study-sources-title">Studies at this position</h2>
    <StudyChapters {...props} />
  </section>
}

/** The same, folded and not looked up until opened: in a playthrough the author's next moves give the answer away. */
export function FoldedStudiesAtPosition(props: AtPosition) {
  const [open, setOpen] = useState(false)
  return <section className={panelStyles.panel} aria-labelledby="study-sources-title">
    <h2 id="study-sources-title">Studies at this position</h2>
    <details className={studyStyles.fold} open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Show what your studies say here</summary>
      {open && <StudyChapters {...props} />}
    </details>
  </section>
}

function StudyChapters({ fen, stepping, onSessionFailure }: AtPosition) {
  const matches = useQuery({
    queryKey: ['studies', 'at', fen],
    queryFn: fen === null ? skipToken : ({ signal }) => fetchStudiesAt(fen, signal),
  })
  const failure = useReadFailure(matches, studyFailure, onSessionFailure, ignoreFailure)
  const state: Load<StudyMatches> = failureView(matches, failure)

  if (fen === null) return <p className={panelStyles.muted}>Studies are shown once the board shows a position.</p>
  if (state.kind === 'loading') return <p role="status">Looking in your studies…</p>
  if (state.kind === 'failed') return <div className={panelStyles.notice} role="alert">
    <p>Your studies could not be searched.</p>
    <button type="button" onClick={() => void matches.refetch()}>Try again</button>
  </div>
  const { matches: chapters, chapterCount } = state.data
  if (chapters.length === 0) return <p className={panelStyles.muted}>
    None of your studies reaches this position. <Link to="/openings/studies">Add studies on the Studies page</Link>.
  </p>
  return <>
    <ul className={studyStyles.matches}>
      {chapters.map((match) => <li key={`${match.study.id}:${match.chapterIndex}`}>
        <p className={studyStyles.matchTitle}>
          <a href={match.chapterUrl} target="_blank" rel="noreferrer">{match.chapterName}</a>
          <span className={panelStyles.muted}> in {match.study.name}{match.study.author === null ? '' : ` by ${match.study.author}`}</span>
        </p>
        <MainLineHere match={match} stepping={stepping} />
        {match.sideLineCount > 0 && <details className={studyStyles.fold}>
          <summary>{sideLinesText(match.sideLineCount)}</summary>
          <ul className={studyStyles.sideLines}>
            {match.sideLines.map((side) => <SideLineHere key={side.line} match={match} side={side} stepping={stepping} />)}
          </ul>
          {match.sideLineCount > match.sideLines.length && <p className={panelStyles.muted}>
            The first {match.sideLines.length} of {sideLinesText(match.sideLineCount)} are listed.
          </p>}
        </details>}
      </li>)}
    </ul>
    {chapterCount > chapters.length && <p className={panelStyles.muted}>
      {chapters.length} of {chapterCount} chapters are listed. Play on to see fewer.
    </p>}
  </>
}

function MainLineHere({ match, stepping }: { match: StudyMatch; stepping: AtPosition['stepping'] }) {
  const main = match.main
  if (main === null) return <p className={panelStyles.muted}>The chapter's main line does not reach this position.</p>
  return <>
    <p className={styles.sourceLabel}>Main line</p>
    {main.comment !== null && <p className={styles.noteText}>{main.comment}</p>}
    {main.next.length > 0 && <p className={panelStyles.muted}>The chapter continues <span className={styles.technical}>{main.next.join(' ')}</span>.</p>}
    {stepping !== undefined && <button type="button" className={studyStyles.gameButton} disabled={stepping.disabled}
      onClick={() => stepping.onOpen(match, 0, main.ply)}>
      Step through this chapter
    </button>}
  </>
}

function SideLineHere({ match, side, stepping }: { match: StudyMatch; side: StudySideLine; stepping: AtPosition['stepping'] }) {
  const first = sideLineLabel(match.start, side.branchPly, side.firstSan)
  const { ply, comment, next } = side.at
  return <li>
    <p className={styles.sourceLabel}>Side line {first}</p>
    {comment !== null && <p className={styles.noteText}>{comment}</p>}
    {next.length > 0 && <p className={panelStyles.muted}>
      {ply === side.branchPly ? 'It starts here with' : 'It continues'} <span className={styles.technical}>{next.join(' ')}</span>.
    </p>}
    {stepping !== undefined && <button type="button" className={studyStyles.gameButton} disabled={stepping.disabled}
      onClick={() => stepping.onOpen(match, side.line, ply)}>
      Step through side line {first}
    </button>}
  </li>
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

  return <section className={panelStyles.panel} aria-labelledby="wikibooks-title">
    <h2 id="wikibooks-title">Wikibooks</h2>
    {!fromStart && <p className={panelStyles.muted}>Wikibooks pages follow lines from the starting position, so there is none for a saved position.</p>}
    {fromStart && state === null && <>
      <p className={panelStyles.muted}>The "Chess Opening Theory" page for this line, or the nearest one before it. It is fetched from Wikibooks when you ask and saved for 30 days.</p>
      <button type="button" className={studyStyles.gameButton} onClick={load}>Load the Wikibooks page</button>
    </>}
    {state?.kind === 'loading' && <p role="status">Looking for the Wikibooks page…</p>}
    {state?.kind === 'failed' && <div className={panelStyles.notice} role="alert">
      <p>{state.failure.kind === 'rate_limited'
        ? `Wikibooks asked Chess Tweek to slow down. Try again in ${state.failure.retryAfterSeconds} seconds.`
        : 'Wikibooks could not be reached.'}</p>
      <button type="button" onClick={load}>Try again</button>
    </div>}
    {state?.kind === 'ready' && state.data === null && <p className={panelStyles.muted}>Wikibooks has no page for this line.</p>}
    {state?.kind === 'ready' && state.data !== null && <article>
      <p className={studyStyles.matchTitle}><a href={state.data.url} target="_blank" rel="noreferrer">{state.data.title.replace('Chess Opening Theory/', '')}</a></p>
      {state.data.plies < route.moves.length && <p className={panelStyles.muted}>The nearest page covers the first {state.data.plies} of the line's {route.moves.length} moves.</p>}
      {state.data.stale && <p className={panelStyles.notice} role="status">Wikibooks could not be reached, so this is the copy saved on {new Date(state.data.fetchedAt).toLocaleDateString()}.</p>}
      <div className={studyStyles.pageText}>{state.data.text === '' ? 'This page has no text yet.' : state.data.text}</div>
      <p className={panelStyles.muted}>
        From Wikibooks, "Chess Opening Theory", by its contributors, under{' '}
        {state.data.license === 'CC BY-SA 4.0'
          ? <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">{state.data.license}</a>
          : state.data.license}
        . <a href={state.data.url} target="_blank" rel="noreferrer">Open on Wikibooks</a>.
      </p>
    </article>}
  </section>
}
