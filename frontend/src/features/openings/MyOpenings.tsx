import { useMemo } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../shared/api/queryKeys'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import panelStyles from '../../shared/ui/Panel.module.css'
import { reportSessionFailure } from '../puzzles/PuzzlePlayer'
import { loadCategories, type PuzzleCategory } from '../puzzles/puzzles'
import { routePath } from '../../shared/ui/routePath'
import { OpeningSearch } from './OpeningSearch'
import { openingCardHref } from './openingsRoutes'
import { useSavedOpenings, withOpening, withVariation, type OpeningCard } from './savedOpenings'
import styles from './MyOpenings.module.css'

type SessionFailure = 'not_connected' | 'session_unavailable'

/**
 * My Openings (docs/specs/my-openings.md): a card for each opening the owner adds. A card holds only
 * the name, which opens the opening's own page (OpeningView).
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
      : <OpeningSearch label="Find an opening" entries={openings} added={added} onAdd={add} />}
    {cards.length === 0
      ? <p className={panelStyles.muted}>No openings yet. Search for one you play and add it. Its card opens its puzzles, studies and repertoires.</p>
      : <ul className={styles.cards} aria-label="My openings">
        {cards.map((card) => <li key={card.key} className={styles.card}>
          <h3><Link to={routePath(openingCardHref(card.key))}>{card.name}</Link></h3>
        </li>)}
      </ul>}
  </div>
}
