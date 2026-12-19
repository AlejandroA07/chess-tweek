/** Where the engine's status is kept, shared by Settings' Stockfish section and its status panel. */
export const ENGINE_QUERY = ['engine'] as const

export type EngineState =
  | 'not_checked'
  | 'ready'
  | 'not_installed'
  | 'not_executable'
  | 'unsupported_engine'
  | 'not_responding'

export type EngineProfile = {
  id: number
  engineName: string
  threads: number
  hashMb: number
  multiPv: number
  benchmarkPositions: number
  benchmarkNodesPerPosition: number
  nodesPerSecond: number
  quickTargetMs: number
  deepTargetMs: number
  quickNodes: number
  deepNodes: number
  createdAt: string
}

export type EngineStatus = {
  state: EngineState
  path: string | null
  engineName: string | null
  /** Whether the located file is the one chosen in Settings rather than found by the app. */
  chosen: boolean
  profile: EngineProfile | null
}

export type EngineFailure =
  | 'not_connected'
  | 'session_unavailable'
  | 'engine_busy'
  | 'engine_not_ready'
  | 'benchmark_failed'
  | 'engine_unavailable'
  | 'invalid_path'
  | 'location_rejected'

export class EngineRequestError extends Error {
  /** For 'location_rejected': the state the chosen file's check ended in. */
  constructor(readonly failure: EngineFailure, readonly rejectedState: EngineState | null = null) {
    super(failure)
  }
}

/** The longest path the backend accepts. */
export const MAX_ENGINE_PATH_LENGTH = 1024

const STATES: readonly EngineState[] = [
  'not_checked',
  'ready',
  'not_installed',
  'not_executable',
  'unsupported_engine',
  'not_responding',
]

export async function requestEngineStatus(signal: AbortSignal): Promise<EngineStatus> {
  return send('/api/engine', { method: 'GET', signal })
}

export async function runEngineCheck(signal?: AbortSignal): Promise<EngineStatus> {
  return send('/api/engine/health-checks', { method: 'POST', signal })
}

export async function runEngineBenchmark(signal?: AbortSignal): Promise<EngineStatus> {
  return send('/api/engine/benchmarks', { method: 'POST', signal })
}

/** Runs the chosen file once and keeps it only when it answers as Stockfish. */
export async function chooseEngineFile(path: string, signal?: AbortSignal): Promise<EngineStatus> {
  return send('/api/engine/location', {
    method: 'PUT',
    signal,
    body: JSON.stringify({ path }),
  })
}

/** Forgets the chosen file, so the app finds Stockfish itself again. */
export async function forgetEngineFile(signal?: AbortSignal): Promise<EngineStatus> {
  return send('/api/engine/location', { method: 'DELETE', signal })
}

async function send(url: string, init: RequestInit): Promise<EngineStatus> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: init.body === undefined
      ? { Accept: 'application/json' }
      : { Accept: 'application/json', 'Content-Type': 'application/json' },
  })
  if (!response.ok) {
    const { error, state } = await safeError(response)
    if (response.status === 401 || error === 'not_connected') {
      throw new EngineRequestError('not_connected')
    }
    if (error === 'session_unavailable') throw new EngineRequestError('session_unavailable')
    if (error === 'engine_busy') throw new EngineRequestError('engine_busy')
    if (error === 'engine_not_ready') throw new EngineRequestError('engine_not_ready')
    if (error === 'benchmark_failed') throw new EngineRequestError('benchmark_failed')
    if (error === 'invalid_path') throw new EngineRequestError('invalid_path')
    if (error === 'location_rejected' && state !== null) {
      throw new EngineRequestError('location_rejected', state)
    }
    throw new EngineRequestError('engine_unavailable')
  }
  return parseEngineStatus(await response.json() as unknown)
}

async function safeError(response: Response): Promise<{ error: string | null; state: EngineState | null }> {
  try {
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null) return { error: null, state: null }
    const record = body as Record<string, unknown>
    const error = typeof record.error === 'string' && record.error.length <= 64 ? record.error : null
    const state = typeof record.state === 'string' && STATES.includes(record.state as EngineState)
      ? record.state as EngineState
      : null
    return { error, state }
  } catch {
    return { error: null, state: null }
  }
}

export function parseEngineStatus(value: unknown): EngineStatus {
  if (typeof value !== 'object' || value === null) throw new Error('Invalid engine status')
  const record = value as Record<string, unknown>
  if (
    typeof record.state !== 'string' ||
    !STATES.includes(record.state as EngineState) ||
    !(record.path === null || (typeof record.path === 'string' && record.path.length <= 1024)) ||
    !(record.engineName === null ||
      (typeof record.engineName === 'string' && /^Stockfish [A-Za-z0-9 ._+-]{1,48}$/.test(record.engineName))) ||
    (record.state === 'ready') !== (record.engineName !== null) ||
    !(record.chosen === undefined || typeof record.chosen === 'boolean')
  ) {
    throw new Error('Invalid engine status')
  }
  return {
    state: record.state as EngineState,
    path: record.path,
    engineName: record.engineName,
    chosen: record.chosen === true,
    profile: record.profile === null || record.profile === undefined ? null : parseProfile(record.profile),
  }
}

const ENGINE_NAME = /^Stockfish [A-Za-z0-9 ._+-]{1,48}$/

function parseProfile(value: unknown): EngineProfile {
  if (typeof value !== 'object' || value === null) throw new Error('Invalid engine profile')
  const record = value as Record<string, unknown>
  const integer = (field: string, min: number, max: number) => {
    const number = record[field]
    if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < min || number > max) {
      throw new Error('Invalid engine profile')
    }
    return number
  }
  if (
    typeof record.engineName !== 'string' ||
    !ENGINE_NAME.test(record.engineName) ||
    typeof record.createdAt !== 'string' ||
    record.createdAt.length > 40 ||
    !Number.isFinite(Date.parse(record.createdAt))
  ) {
    throw new Error('Invalid engine profile')
  }
  const profile: EngineProfile = {
    id: integer('id', 1, Number.MAX_SAFE_INTEGER),
    engineName: record.engineName,
    threads: integer('threads', 1, 64),
    hashMb: integer('hashMb', 16, 4096),
    multiPv: integer('multiPv', 1, 10),
    benchmarkPositions: integer('benchmarkPositions', 1, 64),
    benchmarkNodesPerPosition: integer('benchmarkNodesPerPosition', 1_000, 100_000_000),
    nodesPerSecond: integer('nodesPerSecond', 10_000, 1_000_000_000),
    quickTargetMs: integer('quickTargetMs', 1, 600_000),
    deepTargetMs: integer('deepTargetMs', 1, 600_000),
    quickNodes: integer('quickNodes', 10_000, 1_000_000_000),
    deepNodes: integer('deepNodes', 10_000, 1_000_000_000),
    createdAt: record.createdAt,
  }
  if (profile.deepNodes < profile.quickNodes) throw new Error('Invalid engine profile')
  return profile
}
