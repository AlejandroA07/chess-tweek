import { useEffect, useState } from 'react'
import { DashboardCards, connectedStatus, type CardStatus } from './DashboardCards'
import { CatalogRequestError, requestCatalogTotal } from './gameCatalog'
import { GAME_LISTS, SAVED_PLAYTHROUGHS, gameCountText, type GameListKey } from './gameLists'
import { StudyRequestError, listPlaythroughs } from './openingExplorer'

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
  const [playthroughs, setPlaythroughs] = useState<CardStatus>({ kind: 'loading' })

  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    /** Shows one card's request as loading, then its sentence, or a failure. */
    const settle = <T,>(request: Promise<T>, set: (status: CardStatus) => void, text: (value: T) => string) => {
      set({ kind: 'loading' })
      request
        .then((value) => set({ kind: 'ready', text: text(value) }))
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return
          const failure = sessionFailure(error)
          if (failure !== null) onSessionFailure(failure)
          set({ kind: 'failed' })
        })
    }
    for (const list of GAME_LISTS) {
      settle(
        requestCatalogTotal(controller.signal, list.baseline),
        (status) => setCounts((current) => ({ ...current, [list.key]: status })),
        (total) => gameCountText(total, list.noun),
      )
    }
    settle(listPlaythroughs(controller.signal), setPlaythroughs, (saved) => playthroughCountText(saved.length))
    return () => controller.abort()
  }, [connected, onSessionFailure])

  return (
    <DashboardCards
      label="Games lists"
      disconnectedText="Connect Lichess to see your games"
      cards={[
        ...GAME_LISTS.map((list) => ({
          title: list.title,
          detail: list.detail,
          href: list.href,
          status: connectedStatus(connectionState, counts[list.key] ?? { kind: 'loading' }),
        })),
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

/** A lost or unavailable session from either kind of request, or null for any other failure. */
function sessionFailure(error: unknown): 'not_connected' | 'session_unavailable' | null {
  if (error instanceof CatalogRequestError &&
      (error.failure === 'not_connected' || error.failure === 'session_unavailable')) return error.failure
  if (error instanceof StudyRequestError &&
      (error.failure.kind === 'not_connected' || error.failure.kind === 'session_unavailable')) return error.failure.kind
  return null
}

function playthroughCountText(count: number) {
  if (count === 0) return 'No saved playthroughs yet'
  return count === 1 ? '1 saved playthrough' : `${count} saved playthroughs`
}
