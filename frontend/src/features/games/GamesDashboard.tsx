import { useEffect, useState } from 'react'
import { DashboardCards, connectedStatus, settleCardStatus, type CardStatus } from '../../shared/ui/DashboardCards'
import { CatalogRequestError, requestCatalogTotal } from './gameCatalog'
import { GAME_LISTS, PRACTICE_GAMES, SAVED_PLAYTHROUGHS, gameCountText, type GameListKey } from './gameLists'
import { StudyRequestError, listPlaythroughs } from '../openings/openingExplorer'
import { GameRequestError, loadSavedGames } from '../practice/guidedGameApi'

type ConnectionState = 'checking' | 'disconnected' | 'connected' | 'unavailable'

/**
 * The Games Dashboard: one card per games list, each with its number of games. The counts need
 * the Lichess connection, so nothing is requested without it.
 */
export function GamesDashboard({
  connectionState,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
}) {
  const connected = connectionState === 'connected'
  const [counts, setCounts] = useState<Partial<Record<GameListKey, CardStatus>>>({})
  const [practice, setPractice] = useState<CardStatus>({ kind: 'loading' })
  const [playthroughs, setPlaythroughs] = useState<CardStatus>({ kind: 'loading' })

  // Raised by Try again: every status is read once more.
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    const settle = <T,>(request: Promise<T>, set: (status: CardStatus) => void, text: (value: T) => string) =>
      settleCardStatus(request, set, text, sessionFailure, onSessionFailure)
    for (const list of GAME_LISTS) {
      settle(
        requestCatalogTotal(controller.signal, list.baseline),
        (status) => setCounts((current) => ({ ...current, [list.key]: status })),
        (total) => gameCountText(total, list.noun),
      )
    }
    settle(loadSavedGames(controller.signal), setPractice, (saved) => practiceCountText(saved.games.length))
    settle(listPlaythroughs(controller.signal), setPlaythroughs, (saved) => playthroughCountText(saved.length))
    return () => controller.abort()
  }, [connected, onSessionFailure, attempt])

  return (
    <DashboardCards
      onRetry={connected ? () => setAttempt((count) => count + 1) : undefined}
      label="Games lists"
      heading="Games lists"
      disconnectedText="Connect Lichess to see your games"
      cards={[
        ...GAME_LISTS.map((list) => ({
          title: list.title,
          detail: list.detail,
          href: list.href,
          status: connectedStatus(connectionState, counts[list.key] ?? { kind: 'loading' }),
        })),
        {
          title: 'Practice Games',
          detail: 'Games you saved in Practice positions, to look through or to continue. They keep Stockfish\'s verdicts and count in no statistics.',
          href: PRACTICE_GAMES,
          status: connectedStatus(connectionState, practice),
        },
        {
          title: 'Saved Playthroughs',
          detail: 'Lines you played against Stockfish from a study position and saved. They keep Stockfish\'s verdicts, are not analyzed again, and do not count in your game statistics.',
          href: SAVED_PLAYTHROUGHS,
          status: connectedStatus(connectionState, playthroughs),
        },
      ]}
    />
  )
}

/** A lost or unavailable session from any of these requests, or null for any other failure. */
function sessionFailure(error: unknown): 'not_connected' | 'session_unavailable' | null {
  if (error instanceof CatalogRequestError &&
      (error.failure === 'not_connected' || error.failure === 'session_unavailable')) return error.failure
  if (error instanceof StudyRequestError &&
      (error.failure.kind === 'not_connected' || error.failure.kind === 'session_unavailable')) return error.failure.kind
  if (error instanceof GameRequestError &&
      (error.code === 'not_connected' || error.code === 'session_unavailable')) return error.code
  return null
}

function practiceCountText(count: number) {
  if (count === 0) return 'No practice games yet'
  return count === 1 ? '1 practice game' : `${count} practice games`
}

function playthroughCountText(count: number) {
  if (count === 0) return 'No saved playthroughs yet'
  return count === 1 ? '1 saved playthrough' : `${count} saved playthroughs`
}
