import type {
  EngineProfileResponse,
  EngineResponse,
  EngineState as EngineStateResponse,
} from '../../shared/api/apiTypes'
import { errorCode } from '../../shared/api/responseErrorCode'

/** Where the engine's status is kept, shared by Settings' Stockfish section and its status panel. */
export const ENGINE_QUERY = ['engine'] as const

// The status is generated from the backend (spec 5.4).
export type EngineState = EngineStateResponse
export type EngineProfile = EngineProfileResponse
export type EngineStatus = EngineResponse

export type EngineFailure =
  | 'not_connected'
  | 'session_unavailable'
  | 'engine_busy'
  | 'engine_not_ready'
  | 'benchmark_failed'
  | 'engine_unavailable'

export class EngineRequestError extends Error {
  constructor(readonly failure: EngineFailure) {
    super(failure)
  }
}

export async function requestEngineStatus(signal: AbortSignal): Promise<EngineStatus> {
  return send('/api/engine', { method: 'GET', signal })
}

export async function runEngineCheck(signal?: AbortSignal): Promise<EngineStatus> {
  return send('/api/engine/health-checks', { method: 'POST', signal })
}

export async function runEngineBenchmark(signal?: AbortSignal): Promise<EngineStatus> {
  return send('/api/engine/benchmarks', { method: 'POST', signal })
}

async function send(url: string, init: RequestInit): Promise<EngineStatus> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    const error = await errorCode(response)
    if (response.status === 401 || error === 'not_connected') {
      throw new EngineRequestError('not_connected')
    }
    if (error === 'session_unavailable') throw new EngineRequestError('session_unavailable')
    if (error === 'engine_busy') throw new EngineRequestError('engine_busy')
    if (error === 'engine_not_ready') throw new EngineRequestError('engine_not_ready')
    if (error === 'benchmark_failed') throw new EngineRequestError('benchmark_failed')
    throw new EngineRequestError('engine_unavailable')
  }
  return await response.json() as EngineResponse
}
