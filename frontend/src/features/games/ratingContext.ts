import type {
  BotGroupResponse,
  BotRecordResponse,
  RatingContextResponse,
  RatingPointResponse,
  SpeedRatingResponse,
} from '../../shared/api/apiTypes'
import type { GameSource } from './gameRef'
import { errorCode } from '../../shared/api/responseErrorCode'

export type HistorySpeed = 'rapid' | 'blitz' | 'bullet' | 'classical'

export const HISTORY_SPEEDS: readonly HistorySpeed[] = ['rapid', 'blitz', 'bullet', 'classical']

// The answer's shapes are generated from the backend (spec 5.4).
export type RatingPoint = RatingPointResponse

/** The backend sends one history for each of the four history speeds, in that order. */
export type SpeedRating = Omit<SpeedRatingResponse, 'speed'> & { speed: HistorySpeed }

export type BotGroup =
  | { type: 'lichess_ai'; aiLevel: number; wins: number; draws: number; losses: number; games: number }
  | {
      type: 'bot_rating_band'
      ratingFrom: number
      ratingTo: number
      wins: number
      draws: number
      losses: number
      games: number
    }
  | { type: 'bot_unrated'; wins: number; draws: number; losses: number; games: number }

export type BotRecord = Omit<BotRecordResponse, 'groups'> & { groups: BotGroup[] }

export type RatingContext = {
  ratings: SpeedRating[]
  botRecord: BotRecord
}

/** The newest stored rating at a speed with its game's time, or null when no rated game at that speed is stored. */
export function latestRatingPoint(context: RatingContext, speed: HistorySpeed): RatingPoint | null {
  const points = context.ratings.find((rating) => rating.speed === speed)?.points ?? []
  return points.length > 0 ? points[points.length - 1] : null
}

export type RatingContextFailure =
  | 'not_connected'
  | 'session_unavailable'
  | 'rating_context_unavailable'

export class RatingContextRequestError extends Error {
  constructor(readonly failure: RatingContextFailure) {
    super(failure)
  }
}

export async function requestRatingContext(
  signal: AbortSignal,
  source: GameSource = 'lichess',
): Promise<RatingContext> {
  const query = source === 'lichess' ? '' : `?source=${source}`
  const response = await fetch(`/api/dashboard/rating-context${query}`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!response.ok) {
    const error = await errorCode(response)
    if (response.status === 401 || error === 'not_connected') {
      throw new RatingContextRequestError('not_connected')
    }
    if (error === 'session_unavailable') {
      throw new RatingContextRequestError('session_unavailable')
    }
    throw new RatingContextRequestError('rating_context_unavailable')
  }
  return ratingContext(await response.json() as RatingContextResponse)
}

/** The answer as the page reads it: each group of games against computers carries only its own fields. */
function ratingContext(value: RatingContextResponse): RatingContext {
  return {
    ratings: value.ratings as SpeedRating[],
    botRecord: { ...value.botRecord, groups: value.botRecord.groups.flatMap(botGroup) },
  }
}

/** A group of games against computers; one without the fields its type needs is left out. */
function botGroup(value: BotGroupResponse): BotGroup[] {
  const { type, wins, draws, losses, games, aiLevel, ratingFrom, ratingTo } = value
  const tally = { wins, draws, losses, games }
  if (type === 'lichess_ai') return aiLevel === null ? [] : [{ type, aiLevel, ...tally }]
  if (type === 'bot_rating_band') {
    return ratingFrom === null || ratingTo === null ? [] : [{ type, ratingFrom, ratingTo, ...tally }]
  }
  return [{ type, ...tally }]
}
