import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../shared/api/queryKeys'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { DashboardCards, connectedStatus, type CardStatus } from '../../shared/ui/DashboardCards'
import { loadOverview } from './ownPuzzleApi'
import { reportSessionFailure, type SessionFailure } from './PuzzlePlayer'
import { HIDDEN_THEMES } from './puzzleThemes'
import { formatCount, type LoadState } from './puzzleViews'
import { countText } from '../../shared/ui/countText'
import { completedText } from './dashboardText'

export { completedText } from './dashboardText'
import { ACTIVE_LISTS, loadLadderPatterns, loadListCounts, type ListCount, type PuzzleCategory } from './puzzles'
import type { ConnectionState } from '../practice/thinkingPracticeParts'

type StatusKey = 'random' | 'themes' | 'openings' | 'ladders' | 'repetition' | 'own'

const CARDS: { title: string; detail: string; href: string; statusKey: StatusKey }[] = [
  {
    title: 'Random',
    detail: 'One new puzzle at a time, only ones you have not completed. Your first completed attempt places each one in a Training List.',
    href: '#/puzzles/random',
    statusKey: 'random',
  },
  {
    title: 'Themes',
    detail: 'Forks, pins, mating patterns, endgames, and more, ordered as on Lichess.',
    href: '#/puzzles/themes',
    statusKey: 'themes',
  },
  {
    title: 'Openings',
    detail: 'Every opening family with all of its variations, by popularity or alphabetically.',
    href: '#/puzzles/openings',
    statusKey: 'openings',
  },
  {
    title: 'Pattern ladders',
    detail: 'One mate or tactic in a rating package, climbed from its lowest rating to its highest. Your place is saved.',
    href: '#/puzzles/ladders',
    statusKey: 'ladders',
  },
  {
    title: 'Repetition',
    detail: 'Repeat Hard to Solve, Wrong Moves, Worth Repeating, and Retiring puzzles until they are Mastered.',
    href: '#/puzzles/repetition',
    statusKey: 'repetition',
  },
  {
    title: 'Own Puzzles',
    detail: 'Your own inaccuracies, mistakes, and blunders from My Moves analysis, kept apart from the Lichess library.',
    href: '#/puzzles/own',
    statusKey: 'own',
  },
]

const LOADING: CardStatus = { kind: 'loading' }
const FAILED: CardStatus = { kind: 'failed' }

/**
 * The Puzzles Dashboard: one card per Puzzles area, each with a status line in words. Saved
 * progress needs the Lichess connection, so nothing is requested without it. Themes and Openings
 * reuse the categories the Puzzles screens already load.
 */
export function PuzzlesDashboard({
  connectionState,
  categories,
  categoriesState,
  onRetryCategories,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  categories: PuzzleCategory[] | null
  categoriesState: LoadState
  /** Reads the categories again; the page above owns that read. */
  onRetryCategories: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const connected = connectionState === 'connected'
  // A failed read shows as failed on its card, after a lost session is handed to the shell.
  const listsQuery = useQuery({
    queryKey: queryKeys.puzzleLists,
    queryFn: ({ signal }) => loadListCounts(signal),
    enabled: connected,
  })
  const laddersQuery = useQuery({
    queryKey: queryKeys.puzzleLadders,
    queryFn: ({ signal }) => loadLadderPatterns(signal),
    enabled: connected,
  })
  const ownQuery = useQuery({
    queryKey: queryKeys.ownOverview,
    queryFn: ({ signal }) => loadOverview(signal),
    enabled: connected,
  })
  useReadFailure(listsQuery, reportSessionFailure, onSessionFailure, ignoreFailure)
  useReadFailure(laddersQuery, reportSessionFailure, onSessionFailure, ignoreFailure)
  useReadFailure(ownQuery, reportSessionFailure, onSessionFailure, ignoreFailure)
  const listsView = queryView(listsQuery, false)
  const laddersView = queryView(laddersQuery, false)
  const ownView = queryView(ownQuery, false)
  const lists: ListCount[] | 'loading' | 'failed' = listsView.kind === 'ready'
    ? listsView.data
    : listsView.kind === 'error' ? 'failed' : 'loading'
  const ladders: CardStatus = laddersView.kind === 'ready'
    ? { kind: 'ready', text: countText(laddersView.data.length, 'pattern', 'patterns') }
    : laddersView.kind === 'error' ? FAILED : LOADING
  const own: CardStatus = ownView.kind === 'ready'
    ? { kind: 'ready', text: newOwnText(ownView.data.newPuzzles) }
    : ownView.kind === 'error' ? FAILED : LOADING

  const statuses: Record<StatusKey, CardStatus> = {
    random: fromLists(lists, (counts) => completedText(total(counts))),
    themes: fromCategories(categories, categoriesState, (all) =>
      countText(all.filter((category) => category.kind === 'theme' && !HIDDEN_THEMES.has(category.key)).length,
        'theme', 'themes')),
    openings: fromCategories(categories, categoriesState, (all) =>
      countText(all.filter((category) => category.kind === 'opening-family').length,
        'opening family', 'opening families')),
    ladders,
    repetition: fromLists(lists, (counts) => repetitionText(
      total(counts.filter((count) => (ACTIVE_LISTS as string[]).includes(count.list))),
      total(counts.filter((count) => count.list === 'mastered')),
    )),
    own,
  }

  // Try again reads only what failed: the others keep their counts on screen.
  const retry = () => {
    for (const query of [listsQuery, laddersQuery, ownQuery]) {
      if (query.isError) void query.refetch()
    }
    if (categoriesState === 'failed') onRetryCategories()
  }

  return (
    <DashboardCards
      onRetry={connected ? retry : undefined}
      label="Puzzles areas"
      heading="Puzzles areas"
      disconnectedText="Connect Lichess to train puzzles"
      cards={CARDS.map(({ statusKey, ...card }) => ({ ...card, status: connectedStatus(connectionState, statuses[statusKey]) }))}
    />
  )
}

function fromLists(lists: ListCount[] | 'loading' | 'failed', text: (counts: ListCount[]) => string): CardStatus {
  if (lists === 'loading') return LOADING
  if (lists === 'failed') return FAILED
  return { kind: 'ready', text: text(lists) }
}

function fromCategories(
  categories: PuzzleCategory[] | null,
  state: LoadState,
  text: (categories: PuzzleCategory[]) => string,
): CardStatus {
  if (state === 'loading') return LOADING
  if (state === 'failed' || categories === null) return FAILED
  return { kind: 'ready', text: text(categories) }
}

function total(counts: ListCount[]) {
  return counts.reduce((sum, count) => sum + count.puzzles, 0)
}

export function repetitionText(active: number, mastered: number) {
  const repeat = active === 0 ? 'No puzzles to repeat' : `${countText(active, 'puzzle', 'puzzles')} to repeat`
  return mastered === 0 ? repeat : `${repeat}; ${formatCount(mastered)} Mastered`
}

export function newOwnText(count: number) {
  return count === 0 ? 'No new Own Puzzles' : `${countText(count, 'new Own Puzzle', 'new Own Puzzles')}`
}
