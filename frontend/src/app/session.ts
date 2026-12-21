// Who is connected to Lichess, read from the backend's session. Moved from App.tsx.
import type { Account, LichessSessionSessionResponse } from '../shared/api/apiTypes'
import { SERVER_ERROR } from '../shared/api/trainingErrorCodes'
import { errorCode } from '../shared/api/responseErrorCode'

/** The connected account, generated from the backend (spec 5.4); `ratingsCheckedAt` is when its ratings were last read. */
export type LichessAccount = Account
export const SESSION_QUERY = ['session'] as const

export type SessionState =
  | { kind: 'checking' }
  | { kind: 'disconnected' }
  | { kind: 'connected'; account: LichessAccount }
  | { kind: 'unavailable' }
export type CallbackNotice = 'cancelled' | 'invalid' | 'unavailable'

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
  const { connected, account } = await response.json() as LichessSessionSessionResponse
  if (!connected && account === null) return { kind: 'disconnected' }
  if (!connected || account === null) throw new Error('Invalid session response')
  return { kind: 'connected', account }
}

export function readCallbackNotice(): CallbackNotice | null {
  const result = new URLSearchParams(window.location.search).get('lichess')
  return result === 'cancelled' || result === 'invalid' || result === 'unavailable' ? result : null
}
