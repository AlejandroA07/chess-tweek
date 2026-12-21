import type { FavoritesResponse } from '../../shared/api/apiTypes'
import { gameApiPath, gameKey, isGameRef, type GameRef } from './gameRef'

/** Why a favorite could not be read or changed. */
export class FavoriteRequestError extends Error {
  constructor(readonly code: 'not_connected' | 'not_found' | 'too_many' | 'unavailable') {
    super(code)
  }
}

/** The keys ({@link gameKey}) of the account's favorite games. */
export async function loadFavoriteKeys(signal?: AbortSignal): Promise<Set<string>> {
  const response = await fetch('/api/games/favorites', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  })
  requireResponse(response)
  const { games } = await response.json() as FavoritesResponse
  return new Set(games.map((game) => {
    if (!isGameRef(game.source, game.id)) throw new FavoriteRequestError('unavailable')
    return gameKey(game)
  }))
}

/** Stars or unstars one of the account's games. */
export async function setFavorite(game: GameRef, favorite: boolean): Promise<void> {
  const response = await fetch(`${gameApiPath(game)}/favorite`, {
    method: favorite ? 'PUT' : 'DELETE',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  requireResponse(response)
}

function requireResponse(response: Response) {
  if (response.ok) return
  if (response.status === 401) throw new FavoriteRequestError('not_connected')
  if (response.status === 404) throw new FavoriteRequestError('not_found')
  if (response.status === 409) throw new FavoriteRequestError('too_many')
  throw new FavoriteRequestError('unavailable')
}

/** What went wrong with a star, in words. */
export function favoriteFailureText(error: unknown) {
  if (error instanceof FavoriteRequestError && error.code === 'too_many') {
    return 'You already keep the most favorite games allowed (200). Remove one to add another.'
  }
  if (error instanceof FavoriteRequestError && error.code === 'not_found') {
    return 'That game is no longer stored, so it cannot be a favorite.'
  }
  return 'The favorite could not be changed. Try again.'
}
