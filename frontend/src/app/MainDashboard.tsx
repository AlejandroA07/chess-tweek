import { useEffect, useState } from 'react'
import { DashboardCards, connectedStatus, settleCardStatus, type CardStatus } from '../shared/ui/DashboardCards'
import styles from './MainDashboard.module.css'
import { CatalogRequestError, EMPTY_CATALOG_FILTERS, requestCatalogTotal } from '../features/games/gameCatalog'
import { gameCountText } from '../features/games/gameLists'
import { ExplorerRequestError } from '../features/openings/explorerNotes'
import { loadCards, savedOpeningsText } from '../features/openings/savedOpenings'
import { completedText } from '../features/puzzles/dashboardText'
import { loadListCounts, PuzzleRequestError } from '../features/puzzles/puzzles'
import type { AccountAccess } from '../shared/ui/AccountPending'
import { loadWoodpecker } from '../features/puzzles/woodpeckerApi'
import { woodpeckerText } from '../features/puzzles/woodpeckerText'
import { reloadPage } from '../shared/ui/reloadPage'

type SessionFailure = 'not_connected' | 'session_unavailable'

const LOADING: CardStatus = { kind: 'loading' }

/**
 * The Dashboard's cards: one per navigation destination except Dashboard and Settings, in the
 * navigation's order, beside the summary card, two by two. Nothing is requested until the local
 * account is open.
 */
export function MainDashboard({
  connectionState,
  onSessionFailure,
}: {
  connectionState: AccountAccess
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const connected = connectionState === 'connected'
  const [training, setTraining] = useState<CardStatus>(LOADING)
  const [games, setGames] = useState<CardStatus>(LOADING)
  const [puzzles, setPuzzles] = useState<CardStatus>(LOADING)
  const [openings, setOpenings] = useState<CardStatus>(LOADING)

  // Raised by Try again: every status is read once more.
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    const settle = <T,>(request: Promise<T>, set: (status: CardStatus) => void, text: (value: T) => string) =>
      settleCardStatus(request, set, text, sessionFailure, onSessionFailure)
    // Training's status is Woodpecker's, the Training mode that counts through a set.
    settle(loadWoodpecker(controller.signal), setTraining, woodpeckerText)
    settle(requestCatalogTotal(controller.signal, EMPTY_CATALOG_FILTERS), setGames,
      (total) => gameCountText(total, 'stored games'))
    settle(loadListCounts(controller.signal), setPuzzles,
      (counts) => completedText(counts.reduce((sum, count) => sum + count.puzzles, 0)))
    settle(loadCards(controller.signal), setOpenings, savedOpeningsText)
    return () => controller.abort()
  }, [connected, onSessionFailure, attempt])

  return (
    // Its own heading keeps the cards out from under "Ratings" in the page's heading outline.
    <section className={styles.destinations} aria-labelledby="destinations-title">
      <h2 id="destinations-title" className={styles.visuallyHidden}>Destinations</h2>
      <DashboardCards
        onRetry={connected ? () => setAttempt((count) => count + 1) : reloadPage}
        label="Destinations"
        columns={2}
        compact
        cards={[
          {
            title: 'Training',
            detail: 'Practice positions, games against Stockfish, Guided Reasoning, Tactic patterns, and Woodpecker.',
            href: '#/training/thinking',
            status: connectedStatus(connectionState, training),
          },
          {
            title: 'Games',
            detail: 'Your Lichess, Chess.com and bot games, reviewed games, favorites, and saved playthroughs.',
            href: '#/games',
            status: connectedStatus(connectionState, games),
          },
          {
            title: 'Puzzles',
            detail: 'Lichess puzzles by theme, opening, and pattern, repetition of your Training Lists, and your Own Puzzles.',
            href: '#/puzzles',
            status: connectedStatus(connectionState, puzzles),
          },
          {
            title: 'Openings',
            detail: 'The opening explorer, the openings you add with their puzzles, and your Lichess studies.',
            href: '#/openings',
            status: connectedStatus(connectionState, openings),
          },
        ]}
      />
    </section>
  )
}

/** A lost or unavailable session from any of the four kinds of request, or null for any other failure. */
function sessionFailure(error: unknown): SessionFailure | null {
  const kind = error instanceof PuzzleRequestError ? error.code
    : error instanceof CatalogRequestError ? error.failure
      : error instanceof ExplorerRequestError ? error.failure.kind
        : null
  return kind === 'not_connected' || kind === 'session_unavailable' ? kind : null
}
