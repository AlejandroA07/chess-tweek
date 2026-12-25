import type {
  ChessComRetrievalResponse,
  LichessGameRetrievalRetrievalResponse,
} from '../../shared/api/apiTypes'
import type { GameSource } from './gameRef'
import { errorCode } from '../../shared/api/responseErrorCode'

/**
 * A retrieval's counts, generated from the backend (spec 5.4). The Lichess answer has no `mode` or
 * `moreAvailable`; the page reads it as an answer with no mode and nothing more available.
 */
export type GameRetrievalResult = ChessComRetrievalResponse

/** A batch by number and optional date, or Chess.com's new games since the newest stored one. */
export type RetrievalRequest = { kind: 'batch'; count: number; before: string | null } | { kind: 'new' }

/** The most games one Chess.com new-games retrieval stores. */
export const MAX_NEW_GAMES = 200

export type GameRetrievalFailure =
  | 'not_connected'
  | 'rate_limited'
  | 'busy'
  | 'username_missing'
  | 'player_not_found'
  | 'no_stored_games'
  | 'unavailable'

/** The sites games are retrieved from; bot games are played here and imports are pasted. */
export type RetrievalSite = Exclude<GameSource, 'bot' | 'import'>

const ENDPOINTS: Record<RetrievalSite, string> = {
  lichess: '/api/lichess/games/retrievals',
  chesscom: '/api/chesscom/games/retrievals',
}

export class GameRetrievalError extends Error {
  constructor(
    readonly failure: GameRetrievalFailure,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(failure)
  }
}

export async function retrieveGames(
  site: RetrievalSite,
  request: RetrievalRequest,
  signal: AbortSignal,
): Promise<GameRetrievalResult> {
  if (request.kind === 'new' && site !== 'chesscom') throw new Error('New games are a Chess.com retrieval')
  const response = await fetch(ENDPOINTS[site], {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(request.kind === 'new'
      ? { mode: 'new' }
      : { count: request.count, before: request.before }),
    signal,
  })
  if (!response.ok) {
    const code = await errorCode(response)
    if (response.status === 401 || code === 'not_connected') {
      throw new GameRetrievalError('not_connected')
    }
    if (response.status === 429 || code === 'lichess_rate_limited' || code === 'chesscom_rate_limited') {
      throw new GameRetrievalError('rate_limited', retryDelay(response))
    }
    if (code === 'chesscom_username_missing') throw new GameRetrievalError('username_missing')
    if (code === 'chesscom_player_not_found') throw new GameRetrievalError('player_not_found')
    if (code === 'chesscom_no_stored_games') throw new GameRetrievalError('no_stored_games')
    if (response.status === 409 || code === 'retrieval_already_running') {
      throw new GameRetrievalError('busy')
    }
    throw new GameRetrievalError('unavailable')
  }

  if (site === 'chesscom') return await response.json() as ChessComRetrievalResponse
  const body = await response.json() as LichessGameRetrievalRetrievalResponse
  return { ...body, mode: null, moreAvailable: false }
}

function retryDelay(response: Response) {
  const value = response.headers.get('Retry-After')
  if (value === null || !/^\d{1,6}$/.test(value)) return 60
  const seconds = Number(value)
  return Number.isSafeInteger(seconds) && seconds >= 1 && seconds <= 86_400 ? seconds : 60
}
