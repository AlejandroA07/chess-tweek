import { useId, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../shared/api/queryKeys'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import panelStyles from '../../shared/ui/Panel.module.css'
import { routePath } from '../../shared/ui/routePath'
import { reportSessionFailure } from '../puzzles/PuzzlePlayer'
import { loadCategories, type PuzzleCategory } from '../puzzles/puzzles'
import { boardLineHref } from '../practice/explorerRoute'
import { explorerHref, studyHref } from './explorerRoutes'
import { addStudy, fetchSources, studyFailure } from './openingExplorer'
import { OpeningSearch } from './OpeningSearch'
import { MY_OPENINGS } from './openingsRoutes'
import { studyFailureText } from './OpeningStudySources'
import { loadRepertoires, newRepertoireHref, repertoireHref } from './repertoireApi'
import { studySearchUrl, useSavedOpenings, withVariation, type OpeningCard } from './savedOpenings'
import styles from './MyOpenings.module.css'

type SessionFailure = 'not_connected' | 'session_unavailable'
type OnSessionFailure = (failure: SessionFailure) => void
type ChangeCard = (update: (card: OpeningCard) => OpeningCard) => void

/**
 * One opening of My Openings (docs/specs/my-openings.md): its puzzles, the variations saved on it,
 * and the studies and repertoires the owner connected to it. The app connects nothing by itself.
 */
export function OpeningView({ openingKey, onSessionFailure }: { openingKey: string; onSessionFailure: OnSessionFailure }) {
  const saved = useSavedOpenings(onSessionFailure)
  const view = queryView(saved.query, false)
  const [confirming, setConfirming] = useState(false)
  if (view.kind === 'loading') return <p role="status">Loading the opening…</p>
  if (view.kind === 'error') return <Failed text="The opening could not be loaded." onRetry={() => void saved.query.refetch()} />
  const card = view.data.find((entry) => entry.key === openingKey)
  const back = <Link className={styles.back} to={routePath(MY_OPENINGS)}>Back to My Openings</Link>
  if (card === undefined) return <div className={styles.page}>{back}<p>This opening is not on My Openings.</p></div>
  const change: ChangeCard = (update) =>
    saved.change((cards) => cards.map((entry) => entry.key === card.key ? update(entry) : entry))

  return <div className={styles.page}>
    {back}
    <h2 className={styles.title}>{card.name}</h2>
    {saved.error !== null && <p role="alert">{saved.error}</p>}
    <Side card={card} onChoose={(side) => change((entry) => ({ ...entry, side }))} />
    <Puzzles card={card} onSessionFailure={onSessionFailure} change={change}
      onAdd={(variation) => saved.change((cards) => withVariation(cards, card, variation))} />
    <Studies card={card} change={change} onSessionFailure={onSessionFailure} />
    <Repertoires card={card} change={change} onSessionFailure={onSessionFailure} />
    {card.line.length > 0 && <Section title="Explorer and notes">
      <p className={styles.links}>
        <Link to={routePath(boardLineHref({ from: null, moves: card.line }))}>Open {card.name} in the Explorer</Link>
        {/* Notes move to the Explorer in part 3 of docs/specs/explorer.md. */}
        <Link to={routePath(explorerHref({ from: null, moves: card.line }))}>Notes on {card.name}</Link>
      </p>
    </Section>}
    {confirming
      ? <div className={styles.confirm} role="group" aria-label={`Remove ${card.name}`}>
        <p>Remove {card.name} from My Openings? Its studies and repertoires stay on their own pages.</p>
        <button type="button" autoFocus onClick={() => setConfirming(false)}>Keep it</button>
        <button type="button" onClick={() => {
          saved.change((cards) => cards.filter((entry) => entry.key !== card.key))
          window.location.hash = MY_OPENINGS
        }}>Remove</button>
      </div>
      : <button type="button" className={styles.start} onClick={() => setConfirming(true)}>Remove this opening</button>}
  </div>
}

/** The side the owner plays, whose puzzles Training uses for this opening. */
function Side({ card, onChoose }: { card: OpeningCard; onChoose: (side: 'white' | 'black') => void }) {
  return <fieldset className={styles.side}>
    <legend>You play</legend>
    {(['white', 'black'] as const).map((side) => <label key={side}>
      <input type="radio" name="opening-side" checked={card.side === side} onChange={() => onChoose(side)} />
      {side === 'white' ? 'White' : 'Black'}
    </label>)}
  </fieldset>
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return <section className={panelStyles.panel} aria-labelledby={id}>
    <h3 id={id} className={styles.sectionTitle}>{title}</h3>
    <div className={styles.section}>{children}</div>
  </section>
}

function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  return <div className={panelStyles.notice} role="alert">
    <p>{text}</p>
    <button type="button" onClick={onRetry}>Try again</button>
  </div>
}

function Puzzles({ card, change, onAdd, onSessionFailure }: {
  card: OpeningCard
  change: ChangeCard
  onAdd: (variation: PuzzleCategory) => void
  onSessionFailure: OnSessionFailure
}) {
  const [adding, setAdding] = useState(false)
  const query = useQuery({ queryKey: queryKeys.puzzleCategories, queryFn: ({ signal }) => loadCategories(signal) })
  useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, false)
  // Any variation can go on a card: Lichess files some lines of one opening under several.
  const variations = useMemo(() => (query.data ?? []).filter((entry) => entry.kind === 'opening-variation')
    .sort((left, right) => right.puzzles - left.puzzles || left.name.localeCompare(right.name)), [query.data])
  if (view.kind === 'loading') return <Section title="Puzzles"><p role="status">Loading puzzles…</p></Section>
  if (view.kind === 'error') {
    return <Section title="Puzzles"><Failed text="The puzzles could not be loaded." onRetry={() => void query.refetch()} /></Section>
  }
  const count = (kind: PuzzleCategory['kind'], key: string) =>
    view.data.find((entry) => entry.kind === kind && entry.key === key)?.puzzles ?? 0

  return <Section title="Puzzles">
    <PuzzleLink kind="opening-family" entry={card} puzzles={count('opening-family', card.key)} />
    {card.variations.length > 0 && <ul className={styles.variations} aria-label={`Variations on ${card.name}`}>
      {card.variations.map((variation) => {
        const prefix = `${card.name} `
        const name = variation.name.startsWith(prefix) ? variation.name.slice(prefix.length) : variation.name
        return <li key={variation.key}>
          <PuzzleLink kind="opening-variation" entry={{ key: variation.key, name }} puzzles={count('opening-variation', variation.key)} />
          <button type="button" aria-label={`Remove ${name} from ${card.name}`} onClick={() => change((entry) =>
            ({ ...entry, variations: entry.variations.filter((other) => other.key !== variation.key) }))}>Remove</button>
        </li>
      })}
    </ul>}
    {adding && <OpeningSearch label="Find a variation" entries={variations}
      suggestions={variations.filter((entry) => entry.parentKey === card.key)}
      added={(entry) => card.variations.some((saved) => saved.key === entry.key)} onAdd={onAdd} />}
    <button type="button" className={styles.start} aria-expanded={adding} onClick={() => setAdding(!adding)}>
      {adding ? 'Done adding variations' : 'Add a variation'}
    </button>
  </Section>
}

/** A shortcut to an opening's page in Puzzles; plain text while the library has no puzzles for it. */
function PuzzleLink({ kind, entry, puzzles }: {
  kind: 'opening-family' | 'opening-variation'
  entry: { key: string; name: string }
  puzzles: number
}) {
  const family = kind === 'opening-family'
  const label = family ? 'Puzzles' : entry.name
  return <p className={styles.puzzles}>
    {puzzles === 0
      ? <span>{label}</span>
      : <Link className={family ? styles.primaryLink : undefined} aria-label={family ? `Puzzles: ${entry.name}` : undefined}
        to={`/puzzles/category/${kind}/${encodeURIComponent(entry.key)}`}>{label}</Link>}
    <span className={styles.count}>{puzzles === 0 ? 'None in your library' : puzzles.toLocaleString()}</span>
  </p>
}

/** The studies the owner connected; a study can be added by its link here, which connects it too. */
function Studies({ card, change, onSessionFailure }: { card: OpeningCard; change: ChangeCard; onSessionFailure: OnSessionFailure }) {
  const linkId = useId()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: queryKeys.openingStudies, queryFn: ({ signal }) => fetchSources(signal) })
  useReadFailure(query, studyFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, false)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const connect = (id: string) => change((entry) =>
    entry.studies.includes(id) ? entry : { ...entry, studies: [...entry.studies, id] })
  const add = async (event: FormEvent) => {
    event.preventDefault()
    if (link.trim() === '') return
    setBusy(true)
    setMessage(null)
    try {
      const study = await addStudy(link.trim())
      connect(study.id)
      setLink('')
      await queryClient.invalidateQueries({ queryKey: queryKeys.openingStudies })
    } catch (error: unknown) {
      const failure = studyFailure(error, onSessionFailure)
      if (failure !== null) setMessage(studyFailureText(failure))
    } finally {
      setBusy(false)
    }
  }

  return <Section title="Studies">
    {view.kind === 'loading' && <p role="status">Loading studies…</p>}
    {view.kind === 'error' && <Failed text="The studies could not be loaded." onRetry={() => void query.refetch()} />}
    {view.kind === 'ready' && <Connections what="study" card={card.name}
      items={view.data.studies.map((study) => ({
        id: study.id,
        name: study.name,
        label: <a href={study.url} target="_blank" rel="noreferrer">{study.name}</a>,
        detail: study.author === null ? '' : `by ${study.author}`,
      }))}
      connected={card.studies} onConnect={connect}
      onDisconnect={(id) => change((entry) => ({ ...entry, studies: entry.studies.filter((other) => other !== id) }))} />}
    <form className={styles.search} onSubmit={(event) => void add(event)}>
      <label htmlFor={linkId}>Add a Lichess study by its link</label>
      <input id={linkId} type="url" inputMode="url" value={link} maxLength={200} placeholder="https://lichess.org/study/…"
        onChange={(event) => setLink(event.target.value)} />
      <button type="submit" className={styles.start} disabled={busy || link.trim() === ''}>{busy ? 'Adding…' : 'Add and connect'}</button>
    </form>
    {message !== null && <p role="alert">{message}</p>}
    <p className={styles.links}>
      <a href={studySearchUrl(card.name)} target="_blank" rel="noreferrer">Find studies on Lichess</a>
      {card.line.length > 0 && <Link to={routePath(studyHref({ from: null, moves: card.line }))}>Study this opening on the board</Link>}
    </p>
  </Section>
}

function Repertoires({ card, change, onSessionFailure }: { card: OpeningCard; change: ChangeCard; onSessionFailure: OnSessionFailure }) {
  const query = useQuery({ queryKey: queryKeys.openingRepertoires, queryFn: ({ signal }) => loadRepertoires(signal) })
  useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, false)
  return <Section title="Repertoires">
    {view.kind === 'loading' && <p role="status">Loading repertoires…</p>}
    {view.kind === 'error' && <Failed text="The repertoires could not be loaded." onRetry={() => void query.refetch()} />}
    {view.kind === 'ready' && <Connections what="repertoire" card={card.name}
      items={view.data.repertoires.map((repertoire) => {
        const name = repertoire.subname === '' ? repertoire.name : `${repertoire.name} (${repertoire.subname})`
        return {
          id: repertoire.id,
          name,
          label: <Link to={routePath(repertoireHref(repertoire.id))}>{name}</Link>,
          detail: repertoire.color === 'white' ? 'White' : 'Black',
        }
      })}
      connected={card.repertoires}
      onConnect={(id) => change((entry) =>
        entry.repertoires.includes(id) ? entry : { ...entry, repertoires: [...entry.repertoires, id] })}
      onDisconnect={(id) => change((entry) => ({ ...entry, repertoires: entry.repertoires.filter((other) => other !== id) }))} />}
    <p className={styles.links}><Link to={routePath(newRepertoireHref(card.line))}>New repertoire</Link></p>
  </Section>
}

type Item<Id> = { id: Id; name: string; label: ReactNode; detail: string }

/** The connected studies or repertoires, and the owner's others to choose from. */
function Connections<Id extends string | number>({ what, card, items, connected, onConnect, onDisconnect }: {
  what: 'study' | 'repertoire'
  card: string
  items: Item<Id>[]
  connected: Id[]
  onConnect: (id: Id) => void
  onDisconnect: (id: Id) => void
}) {
  const [choosing, setChoosing] = useState(false)
  const several = what === 'study' ? 'studies' : 'repertoires'
  const own = connected.flatMap((id) => items.filter((item) => item.id === id))
  const others = items.filter((item) => !connected.includes(item.id))
  return <>
    {own.length === 0
      ? <p className={panelStyles.muted}>No {several} connected yet.</p>
      : <ul className={styles.variations} aria-label={`Connected ${several}`}>
        {own.map((item) => <li key={item.id}>
          <span>{item.label} <span className={styles.count}>{item.detail}</span></span>
          <button type="button" aria-label={`Disconnect ${item.name}`} onClick={() => onDisconnect(item.id)}>Disconnect</button>
        </li>)}
      </ul>}
    {choosing && others.length > 0 && <ul className={styles.results} aria-label={`Your other ${several}`}>
      {others.map((item) => <li key={item.id}>
        <span>{item.name} <span className={styles.count}>{item.detail}</span></span>
        <button type="button" aria-label={`Connect ${item.name} to ${card}`} onClick={() => onConnect(item.id)}>Connect</button>
      </li>)}
    </ul>}
    {others.length > 0 && <button type="button" className={styles.start} aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
      {choosing ? 'Done connecting' : `Connect one of your ${several}`}
    </button>}
  </>
}
