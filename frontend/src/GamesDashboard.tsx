import { useEffect, useState } from 'react'
import { DashboardCards, type CardStatus } from './DashboardCards'
import { CatalogRequestError, requestCatalogTotal } from './gameCatalog'
import { GAME_LISTS, gameCountText, type GameListKey } from './gameLists'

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
  const [counts, setCounts] = useState<Record<GameListKey, CardStatus>>(() => allLoading())

  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    setCounts(allLoading())
    for (const list of GAME_LISTS) {
      requestCatalogTotal(controller.signal, list.baseline)
        .then((total) => setCounts((current) => ({
          ...current,
          [list.key]: { kind: 'ready', text: gameCountText(total, list.noun) },
        })))
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return
          if (error instanceof CatalogRequestError &&
              (error.failure === 'not_connected' || error.failure === 'session_unavailable')) {
            onSessionFailure(error.failure)
          }
          setCounts((current) => ({ ...current, [list.key]: { kind: 'failed' } }))
        })
    }
    return () => controller.abort()
  }, [connected, onSessionFailure])

  return (
    <DashboardCards
      label="Games lists"
      disconnectedText="Connect Lichess to see your games"
      cards={GAME_LISTS.map((list) => ({
        title: list.title,
        detail: list.detail,
        href: list.href,
        status: connected ? counts[list.key] : null,
      }))}
    />
  )
}

function allLoading(): Record<GameListKey, CardStatus> {
  return { all: { kind: 'loading' }, lichess: { kind: 'loading' }, chesscom: { kind: 'loading' }, analyzed: { kind: 'loading' } }
}
