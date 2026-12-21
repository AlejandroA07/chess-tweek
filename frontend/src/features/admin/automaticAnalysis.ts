import type {
  AutomaticProblem as AutomaticProblemResponse,
  AutomaticState as AutomaticStateResponse,
  AutomaticWaitReason as AutomaticWaitReasonResponse,
  JobPass,
  StatusResponse,
} from '../../shared/api/apiTypes'
import { errorCode } from '../../shared/api/responseErrorCode'

// The status is generated from the backend (spec 5.4).
export type AutomaticState = AutomaticStateResponse
export type AutomaticPass = JobPass
export type AutomaticWaitReason = AutomaticWaitReasonResponse
export type AutomaticProblem = AutomaticProblemResponse

/** The automatic analysis of the owner's Chess.com games, as the server reports it, with `resumesAt` read as a time. */
export type AutomaticStatus = Omit<StatusResponse, 'resumesAt'> & { resumesAt: Date | null }

export type AutomaticFailure = 'not_connected' | 'busy' | 'unavailable'

export class AutomaticAnalysisError extends Error {
  constructor(readonly failure: AutomaticFailure) {
    super(failure)
  }
}

export function requestAutomaticStatus(signal?: AbortSignal): Promise<AutomaticStatus> {
  return send('/api/analysis/automatic', { method: 'GET', signal })
}

export function startAutomaticAnalysis(): Promise<AutomaticStatus> {
  return send('/api/analysis/automatic/start', { method: 'POST' })
}

export function stopAutomaticAnalysis(): Promise<AutomaticStatus> {
  return send('/api/analysis/automatic/stop', { method: 'POST' })
}

async function send(url: string, init: RequestInit): Promise<AutomaticStatus> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    const error = await errorCode(response)
    if (response.status === 401 || error === 'not_connected') {
      throw new AutomaticAnalysisError('not_connected')
    }
    if (error === 'automatic_analysis_busy') throw new AutomaticAnalysisError('busy')
    throw new AutomaticAnalysisError('unavailable')
  }
  const status = await response.json() as StatusResponse
  return { ...status, resumesAt: status.resumesAt === null ? null : new Date(status.resumesAt) }
}
