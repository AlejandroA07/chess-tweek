import type { JobFailure, JobPass, JobPerspective, JobResponse, JobState } from '../../shared/api/apiTypes'
import { gameApiPath, isGameRef, type GameRef } from './gameRef'
import { errorCode } from '../../shared/api/responseErrorCode'

// The job's shape is generated from the backend (spec 5.4).
export type AnalysisPerspective = JobPerspective
export type AnalysisState = JobState
export type AnalysisPass = JobPass
export type AnalysisJobFailure = JobFailure

export type AnalysisJob = JobResponse

export type AnalysisRequestFailure =
  | 'not_connected'
  | 'session_unavailable'
  | 'analysis_busy'
  | 'engine_profile_missing'
  | 'analysis_not_supported'
  | 'game_not_found'
  | 'no_running_analysis'
  | 'analysis_unavailable'
  | 'already_analyzed'

export class AnalysisRequestError extends Error {
  constructor(readonly failure: AnalysisRequestFailure) {
    super(failure)
  }
}

const KNOWN_FAILURES: readonly AnalysisRequestFailure[] = [
  'analysis_busy',
  'already_analyzed',
  'engine_profile_missing',
  'analysis_not_supported',
  'game_not_found',
  'no_running_analysis',
  'session_unavailable',
]

export async function startAnalysis(
  game: GameRef,
  perspective: AnalysisPerspective,
): Promise<AnalysisJob> {
  return send(`${gameApiPath(game)}/analyses`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ perspective }),
  }) as Promise<AnalysisJob>
}

export async function requestCurrentAnalysis(signal?: AbortSignal): Promise<AnalysisJob | null> {
  return send('/api/analysis', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
}

export async function cancelAnalysis(): Promise<AnalysisJob> {
  return send('/api/analysis/cancel', {
    method: 'POST',
    headers: { Accept: 'application/json' },
  }) as Promise<AnalysisJob>
}

async function send(url: string, init: RequestInit): Promise<AnalysisJob | null> {
  const response = await fetch(url, { ...init, credentials: 'same-origin' })
  if (!response.ok) {
    const error = await errorCode(response)
    if (response.status === 401 || error === 'not_connected') {
      throw new AnalysisRequestError('not_connected')
    }
    const known = KNOWN_FAILURES.find((failure) => failure === error)
    throw new AnalysisRequestError(known ?? 'analysis_unavailable')
  }
  const { job } = await response.json() as { job: JobResponse | null }
  if (job !== null && !isGameRef(job.source, job.gameId)) throw new Error('Invalid game reference')
  return job
}

/** The stored game an analysis job belongs to. */
export function jobGame(job: AnalysisJob): GameRef {
  return { source: job.source, id: job.gameId }
}
