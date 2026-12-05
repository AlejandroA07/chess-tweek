import type { GameSource } from './gameRef'

export type GameRetrievalResult = {
  requested: number
  received: number
  rejected: number
  created: number
  updated: number
  unchanged: number
  before: string | null
  /** 'new' for Chess.com new games: every game since the newest stored one. */
  mode: 'new' | null
  /** A new-games retrieval stopped at its limit; getting new games again continues. */
  moreAvailable: boolean
}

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

export type RetrievalSite = GameSource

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
    const code = await safeErrorCode(response)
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

  const body: unknown = await response.json()
  const newGames = request.kind === 'new'
  if (
    !isRecord(body) ||
    !isInteger(body.requested, newGames ? MAX_NEW_GAMES : 1, newGames ? MAX_NEW_GAMES : 50) ||
    !isInteger(body.received, 0, body.requested) ||
    !isInteger(body.rejected, 0, site === 'lichess' ? body.requested : 10_000) ||
    !isInteger(body.created, 0, body.received) ||
    !isInteger(body.updated, 0, body.received) ||
    !isInteger(body.unchanged, 0, body.received) ||
    (site === 'lichess' && body.received + body.rejected > body.requested) ||
    body.created + body.updated + body.unchanged !== body.received ||
    !isBeforeDate(body.before) ||
    (newGames && body.before !== null) ||
    // The Lichess endpoint predates these fields; it never answers new games.
    (newGames ? body.mode !== 'new' : body.mode !== undefined && body.mode !== null) ||
    (body.moreAvailable !== undefined && typeof body.moreAvailable !== 'boolean') ||
    (!newGames && body.moreAvailable === true)
  ) {
    throw new Error('Invalid retrieval response')
  }

  return {
    requested: body.requested,
    received: body.received,
    rejected: body.rejected,
    created: body.created,
    updated: body.updated,
    unchanged: body.unchanged,
    before: body.before,
    mode: newGames ? 'new' : null,
    moreAvailable: body.moreAvailable === true,
  }
}

async function safeErrorCode(response: Response) {
  try {
    const body: unknown = await response.json()
    return isRecord(body) && typeof body.error === 'string' && body.error.length <= 64
      ? body.error
      : null
  } catch {
    return null
  }
}

function retryDelay(response: Response) {
  const value = response.headers.get('Retry-After')
  if (value === null || !/^\d{1,6}$/.test(value)) return 60
  const seconds = Number(value)
  return Number.isSafeInteger(seconds) && seconds >= 1 && seconds <= 86_400 ? seconds : 60
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

function isBeforeDate(value: unknown): value is string | null {
  if (value === null) return true
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const timestamp = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value
}
