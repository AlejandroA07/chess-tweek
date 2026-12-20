// Who is connected to Lichess, read from the backend's session. Moved from App.tsx.
import { SERVER_ERROR } from '../shared/api/trainingErrorCodes'
import { errorCode } from '../shared/api/responseErrorCode'

type RatingSpeed = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'correspondence'
export type LichessAccount = {
  id: string
  username: string
  ratings: Record<RatingSpeed, number | null>
  /** When the ratings were last read from Lichess. */
  ratingsCheckedAt: string
}
export const SESSION_QUERY = ['session'] as const

export type SessionState =
  | { kind: 'checking' }
  | { kind: 'disconnected' }
  | { kind: 'connected'; account: LichessAccount }
  | { kind: 'unavailable' }
export type CallbackNotice = 'cancelled' | 'invalid' | 'unavailable'

const ratingSpeeds: RatingSpeed[] = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence']

/** The browser has no install cookie, which loading the page sets. */
export class InstallKeyRequiredError extends Error {
  constructor() {
    super('Reload Chess Tweek')
  }
}

/** Reads who is connected; a 503 means the session store cannot be read. */
export async function readSession(signal: AbortSignal): Promise<SessionState> {
  const response = await fetch('/api/lichess/session', { credentials: 'same-origin', signal })
  if (response.status === 503) return { kind: 'unavailable' }
  if (response.status === 401 && await errorCode(response) === SERVER_ERROR.installKeyRequired) {
    throw new InstallKeyRequiredError()
  }
  if (!response.ok) throw new Error('Session request failed')
  const body: unknown = await response.json()
  return parseSession(body)
}

function parseSession(value: unknown): SessionState {
  if (!isRecord(value) || typeof value.connected !== 'boolean') {
    throw new Error('Invalid session response')
  }
  if (!value.connected && value.account === null) return { kind: 'disconnected' }
  if (!value.connected || !isRecord(value.account)) throw new Error('Invalid session response')

  const { account } = value
  if (
    !isBoundedText(account.id) ||
    !isBoundedText(account.username) ||
    !isRecord(account.ratings) ||
    !isInstant(account.ratingsCheckedAt)
  ) {
    throw new Error('Invalid account response')
  }

  const ratings = account.ratings
  if (
    !ratingSpeeds.every(
      (speed) =>
        ratings[speed] === null ||
        (typeof ratings[speed] === 'number' &&
          Number.isSafeInteger(ratings[speed]) &&
          ratings[speed] >= 0),
    )
  ) {
    throw new Error('Invalid ratings response')
  }

  return {
    kind: 'connected',
    account: {
      id: account.id,
      username: account.username,
      ratings: Object.fromEntries(ratingSpeeds.map((speed) => [speed, ratings[speed]])) as Record<
        RatingSpeed,
        number | null
      >,
      ratingsCheckedAt: account.ratingsCheckedAt,
    },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isInstant(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value))
}

function isBoundedText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64
}

export function readCallbackNotice(): CallbackNotice | null {
  const result = new URLSearchParams(window.location.search).get('lichess')
  return result === 'cancelled' || result === 'invalid' || result === 'unavailable' ? result : null
}
