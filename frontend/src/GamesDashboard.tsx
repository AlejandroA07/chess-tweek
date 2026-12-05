import { useEffect, useState } from 'react'
import { DashboardCards, type CardStatus } from './DashboardCards'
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
  const [counts, setCounts] = useState<Record<GameListKey, CardStatus>>(() => allLoading())
  const [playthroughs, setPlaythroughs] = useState<CardStatus>({ kind: 'loading' })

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
    setPlaythroughs({ kind: 'loading' })
    listPlaythroughs(controller.signal)
      .then((saved) => setPlaythroughs({ kind: 'ready', text: playthroughCountText(saved.length) }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        if (error instanceof StudyRequestError &&
            (error.failure.kind === 'not_connected' || error.failure.kind === 'session_unavailable')) {
          onSessionFailure(error.failure.kind)
        }
        setPlaythroughs({ kind: 'failed' })
      })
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
          status: connected ? counts[list.key] : null,
        })),
        {
          title: 'Saved Playthroughs',
          detail: 'Lines you played against Stockfish from a study position and saved. They keep Stockfish\'s verdicts, are not analyzed again, and do not count in your game statistics.',
          href: SAVED_PLAYTHROUGHS,
          status: connected ? playthroughs : null,
        },
      ]}
    />
  )
}

function allLoading(): Record<GameListKey, CardStatus> {
  return {
    all: { kind: 'loading' },
    lichess: { kind: 'loading' },
    chesscom: { kind: 'loading' },
    analyzed: { kind: 'loading' },
    favorites: { kind: 'loading' },
  }
}

function playthroughCountText(count: number) {
  if (count === 0) return 'No saved playthroughs yet'
  return count === 1 ? '1 saved playthrough' : `${count} saved playthroughs`
}
