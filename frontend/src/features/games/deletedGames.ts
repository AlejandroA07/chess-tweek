import type { DeletedGamesResponse } from '../../shared/api/apiTypes'
import { errorCode } from '../../shared/api/responseErrorCode'
import { gameApiPath, isGameRef, type GameRef } from './gameRef'

/** A game the owner deleted; retrievals skip it until it is restored. */
export type DeletedGame = Omit<DeletedGamesResponse['games'][number], 'source' | 'id'> & GameRef

export type DeletedGamesPage = { total: number; games: DeletedGame[] }

export const DELETED_PAGE_SIZE = 20

export class DeletedGameError extends Error {
  constructor(readonly code: 'not_connected' | 'analysis_busy' | 'not_found' | 'unavailable') {
    super(code)
  }
}

/** Deletes a stored game with its analysis, notes and puzzles. */
export async function deleteGame(game: GameRef): Promise<void> {
  requireGame(game)
  await request(gameApiPath(game), 'DELETE')
}

export async function loadDeletedGames(offset: number, signal?: AbortSignal): Promise<DeletedGamesPage> {
  const response = await request(`/api/deleted-games?offset=${offset}&limit=${DELETED_PAGE_SIZE}`, 'GET', signal)
  const page = await response.json() as DeletedGamesResponse
  page.games.forEach(requireGame)
  return page
}

/** Puts the game back in Games, without its analysis, notes and puzzles. */
export async function restoreGame(game: GameRef): Promise<void> {
  requireGame(game)
  await request(`/api/deleted-games/${game.source}/${encodeURIComponent(game.id)}/restore`, 'POST')
}

function requireGame(game: { source: unknown; id: unknown }) {
  if (!isGameRef(game.source, game.id)) throw new DeletedGameError('unavailable')
}

async function request(url: string, method: string, signal?: AbortSignal) {
  const response = await fetch(url, {
    method, credentials: 'same-origin', headers: { Accept: 'application/json' }, signal,
  })
  if (response.ok) return response
  if (response.status === 401) throw new DeletedGameError('not_connected')
  if (response.status === 404) throw new DeletedGameError('not_found')
  if (await errorCode(response) === 'analysis_busy') throw new DeletedGameError('analysis_busy')
  throw new DeletedGameError('unavailable')
}
