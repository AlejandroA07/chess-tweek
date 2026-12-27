import { useId, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../shared/api/queryKeys'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import panelStyles from '../../shared/ui/Panel.module.css'
import { reportSessionFailure } from '../puzzles/PuzzlePlayer'
import { loadCategories, type PuzzleCategory } from '../puzzles/puzzles'
import { routePath } from '../../shared/ui/routePath'
import { explorerHref, studyHref } from './explorerRoutes'
import { newRepertoireHref } from './repertoireRoutes'
import { studySearchUrl, useSavedOpenings, withOpening, withVariation, type OpeningCard, type OpeningName } from './savedOpenings'
import styles from './MyOpenings.module.css'

type SessionFailure = 'not_connected' | 'session_unavailable'

/** The most openings a search lists at once. */
const MAX_RESULTS = 20

/**
 * My Openings (docs/specs/my-openings.md): a card for each opening the owner adds, with links to
 * its puzzles and to those of the variations saved on it.
 */
export function MyOpenings({ onSessionFailure }: {
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const query = useQuery({ queryKey: queryKeys.puzzleCategories, queryFn: ({ signal }) => loadCategories(signal) })
  useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const saved = useSavedOpenings(onSessionFailure)
  const view = queryView(query, false)
  const cards = queryView(saved.query, false)
  if (view.kind === 'loading' || cards.kind === 'loading') return <p role="status">Loading openings…</p>
  if (view.kind === 'error' || cards.kind === 'error') {
    return <div className={panelStyles.notice} role="alert">
      <p>Your openings could not be loaded.</p>
      <button type="button" onClick={() => {
        void query.refetch()
        void saved.query.refetch()
      }}>Try again</button>
    </div>
  }
  return <Cards cards={cards.data} categories={view.data} error={saved.error} change={saved.change} />
}

function Cards({ cards, categories, error, change }: {
  cards: OpeningCard[]
  categories: PuzzleCategory[]
  error: string | null
  change: (update: (cards: OpeningCard[]) => OpeningCard[]) => void
}) {
  const openings = useMemo(() => categories.filter((category) => category.kind !== 'theme')
    .sort((left, right) => right.puzzles - left.puzzles || left.name.localeCompare(right.name)), [categories])
  const byKey = useMemo(() => new Map(openings.map((entry) => [`${entry.kind} ${entry.key}`, entry])), [openings])

  const familyOf = (entry: PuzzleCategory) =>
    entry.kind === 'opening-family' ? entry : byKey.get(`opening-family ${entry.parentKey}`)
  const added = (entry: PuzzleCategory) => {
    const card = cards.find((candidate) => candidate.key === familyOf(entry)?.key)
    return card !== undefined && (entry.kind === 'opening-family' || card.variations.some((saved) => saved.key === entry.key))
  }
  const add = (entry: PuzzleCategory) => {
    const family = familyOf(entry)
    if (family === undefined) return
    change((saved) => entry.kind === 'opening-family' ? withOpening(saved, family) : withVariation(saved, family, entry))
  }

  return <div className={styles.page}>
    {/* Hidden: the page title is the only visible heading, and the outline should not skip a level. */}
    <h2 className={styles.visuallyHidden}>Your openings</h2>
    {error !== null && <p role="alert">{error}</p>}
    {openings.length === 0
      ? <p className={panelStyles.muted}>No openings to search yet. They come with the Lichess puzzle library, which you can download in Settings.</p>
      : <Search label="Find an opening" entries={openings} added={added} onAdd={add} />}
    {cards.length === 0
      ? <p className={panelStyles.muted}>No openings yet. Search for one you play and add it. Its card opens its puzzles.</p>
      : <ul className={styles.cards} aria-label="My openings">
        {cards.map((card) => <Card key={card.key} card={card} openings={openings} byKey={byKey}
          onAdd={(variation) => change((saved) => withVariation(saved, card, variation))}
          onRemoveVariation={(variation) => change((saved) => saved.map((entry) => entry.key !== card.key ? entry
            : { ...entry, variations: entry.variations.filter((other) => other.key !== variation.key) }))}
          onRemove={() => change((saved) => saved.filter((entry) => entry.key !== card.key))} />)}
      </ul>}
  </div>
}

function Card({ card, openings, byKey, onAdd, onRemoveVariation, onRemove }: {
  card: OpeningCard
  openings: PuzzleCategory[]
  byKey: Map<string, PuzzleCategory>
  onAdd: (variation: OpeningName) => void
  onRemoveVariation: (variation: OpeningName) => void
  onRemove: () => void
}) {
  const [adding, setAdding] = useState(false)
  // Any variation can go on a card: Lichess files some lines of one opening under several.
  const variations = useMemo(() => openings.filter((entry) => entry.kind === 'opening-variation'), [openings])
  const own = useMemo(() => variations.filter((entry) => entry.parentKey === card.key), [variations, card.key])

  return <li className={styles.card}>
    <div className={styles.cardHeader}>
      <h3>{card.name}</h3>
      <button type="button" aria-label={`Remove ${card.name}`} onClick={onRemove}>Remove</button>
    </div>
    <PuzzleLink kind="opening-family" entry={card} puzzles={byKey.get(`opening-family ${card.key}`)?.puzzles ?? 0} />
    <OpeningLinks name={card.name} line={card.line} />
    {card.variations.length > 0 && <ul className={styles.variations} aria-label={`Variations on ${card.name}`}>
      {card.variations.map((variation) => {
        const prefix = `${card.name} `
        const name = variation.name.startsWith(prefix) ? variation.name.slice(prefix.length) : variation.name
        return <li key={variation.key}>
          <div>
            <PuzzleLink kind="opening-variation" entry={{ key: variation.key, name }}
              puzzles={byKey.get(`opening-variation ${variation.key}`)?.puzzles ?? 0} />
            <OpeningLinks name={variation.name} line={variation.line} />
          </div>
          <button type="button" aria-label={`Remove ${name} from ${card.name}`}
            onClick={() => onRemoveVariation(variation)}>
            Remove
          </button>
        </li>
      })}
    </ul>}
    {adding && <Search label={`Find a variation for ${card.name}`} entries={variations} suggestions={own}
      added={(entry) => card.variations.some((saved) => saved.key === entry.key)}
      onAdd={onAdd} />}
    <button className={styles.addVariation} type="button" aria-expanded={adding}
      aria-label={adding ? `Done adding variations to ${card.name}` : `Add a variation to ${card.name}`}
      onClick={() => setAdding(!adding)}>
      {adding ? 'Done' : 'Add a variation'}
    </button>
  </li>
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

/** What else the app has for an opening, from the position its moves reach; Lichess's study search opens in the browser. */
function OpeningLinks({ name, line }: { name: string; line: string[] }) {
  const at = { from: null, moves: line }
  return <p className={styles.links}>
    {line.length > 0 && <>
      <Link to={routePath(studyHref(at))} aria-label={`Study ${name}`}>Study</Link>
      <Link to={routePath(explorerHref(at))} aria-label={`Explorer and notes: ${name}`}>Explorer and notes</Link>
      <Link to={routePath(newRepertoireHref(line))} aria-label={`New repertoire from ${name}`}>New repertoire</Link>
    </>}
    <a href={studySearchUrl(name)} target="_blank" rel="noreferrer" aria-label={`Find studies on Lichess: ${name}`}>Find studies on Lichess</a>
  </p>
}

/** Lower case, without accents, and other signs as spaces: "caro kann" finds "Caro-Kann". */
function searchable(text: string) {
  return text.normalize('NFD').replace(/\p{M}|['’]/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/** A search over openings with an Add button for each; {@code suggestions} show before anything is typed. */
function Search({ label, entries, suggestions = [], added, onAdd }: {
  label: string
  entries: PuzzleCategory[]
  suggestions?: PuzzleCategory[]
  added: (entry: PuzzleCategory) => boolean
  onAdd: (entry: PuzzleCategory) => void
}) {
  const id = useId()
  const [query, setQuery] = useState('')
  const words = searchable(query).split(' ').filter((word) => word !== '')
  const found = words.length === 0 ? suggestions : entries.filter((entry) => {
    const name = searchable(entry.name)
    return words.every((word) => name.includes(word))
  })
  return <div className={styles.search}>
    <label htmlFor={id}>{label}</label>
    <input id={id} type="search" value={query} maxLength={80} autoComplete="off" onChange={(event) => setQuery(event.target.value)} />
    <p className={styles.count} aria-live="polite">
      {words.length > 0 && found.length === 0 && 'No openings match.'}
      {found.length > MAX_RESULTS &&
        `Showing the ${MAX_RESULTS} with the most puzzles, of ${found.length.toLocaleString()}. Type more to find the others.`}
    </p>
    {found.length > 0 && <ul className={styles.results} aria-label={`${label}: results`}>
      {found.slice(0, MAX_RESULTS).map((entry) => <li key={`${entry.kind} ${entry.key}`}>
        <span>{entry.name} <span className={styles.count}>{entry.puzzles.toLocaleString()}</span></span>
        {added(entry)
          ? <span className={styles.count}>Added</span>
          : <button type="button" aria-label={`Add ${entry.name}`} onClick={() => onAdd(entry)}>Add</button>}
      </li>)}
    </ul>}
  </div>
}
