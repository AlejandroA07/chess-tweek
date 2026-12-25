// The stars on a Games list's cards. Moved from GamesLibrary.tsx.
import { useEffect, useState } from 'react'
import type { AccountAccess } from '../../shared/ui/AccountPending'
import type { CatalogGame } from './gameCatalog'
import { FavoriteRequestError, favoriteFailureText, loadFavoriteKeys, setFavorite } from './favoriteGames'
import { gameKey } from './gameRef'

/** The favorite games' keys and starring; `onUnstarred` hears of a game unstarred for good. */
export function useFavoriteStars({
  connectionState,
  onSessionFailure,
  onUnstarred,
}: {
  connectionState: AccountAccess
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
  onUnstarred: (key: string) => void
}) {
  // The favorite games' keys; null while unknown, and then no star is shown.
  const [favorites, setFavorites] = useState<Set<string> | null>(null)
  const [favoritesFailed, setFavoritesFailed] = useState(false)
  const [favoriteMessage, setFavoriteMessage] = useState<string | null>(null)
  // The game whose star is being saved; every star waits until then.
  const [starring, setStarring] = useState<string | null>(null)
  useEffect(() => {
    if (connectionState !== 'connected') return
    const controller = new AbortController()
    loadFavoriteKeys(controller.signal)
      .then((keys) => {
        setFavorites(keys)
        setFavoritesFailed(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFavoritesFailed(true)
      })
    return () => controller.abort()
  }, [connectionState])

  /** Stars or unstars a game at once, and puts the star back if the change fails. */
  const toggleFavorite = async (game: CatalogGame) => {
    if (favorites === null || starring !== null) return
    const key = gameKey(game)
    setStarring(key)
    setFavoriteMessage(null)
    const favorite = !favorites.has(key)
    const flip = (on: boolean) => setFavorites((current) => {
      if (current === null) return current
      const next = new Set(current)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })
    flip(favorite)
    try {
      await setFavorite(game, favorite)
      if (!favorite) onUnstarred(key)
    } catch (error) {
      flip(!favorite)
      if (error instanceof FavoriteRequestError && error.code === 'not_connected') {
        onSessionFailure('not_connected')
        return
      }
      setFavoriteMessage(favoriteFailureText(error))
    } finally {
      setStarring(null)
    }
  }

  return { favorites, favoritesFailed, favoriteMessage, starring, toggleFavorite }
}
