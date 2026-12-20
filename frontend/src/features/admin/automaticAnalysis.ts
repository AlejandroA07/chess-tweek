import { isCount, isOneOf, isRecord } from '../../shared/api/jsonChecks'

export type AutomaticState = 'off' | 'analyzing' | 'waiting' | 'finished' | 'halted'
export type AutomaticPass = 'starting' | 'quick' | 'deep' | 'saving'
export type AutomaticWaitReason = 'rest' | 'owner_using_engine'
export type AutomaticProblem =
  | 'engine_unavailable'
  | 'engine_failed'
  | 'no_profile'
  | 'profile_outdated'
  | 'storage_failed'

/** The automatic analysis of the owner's Chess.com games, as the server reports it. */
export type AutomaticStatus = {
  state: AutomaticState
  eligible: number
  analyzed: number
  skipped: number
  currentGameId: string | null
  pass: AutomaticPass | null
  judged: number
  total: number
  waitReason: AutomaticWaitReason | null
  resumesAt: Date | null
  problem: AutomaticProblem | null
}

export type AutomaticFailure = 'not_connected' | 'busy' | 'unavailable'

export class AutomaticAnalysisError extends Error {
  constructor(readonly failure: AutomaticFailure) {
    super(failure)
  }
}

const STATES: readonly AutomaticState[] = ['off', 'analyzing', 'waiting', 'finished', 'halted']
const PASSES: readonly AutomaticPass[] = ['starting', 'quick', 'deep', 'saving']
const WAIT_REASONS: readonly AutomaticWaitReason[] = ['rest', 'owner_using_engine']
const PROBLEMS: readonly AutomaticProblem[] = [
  'engine_unavailable',
  'engine_failed',
  'no_profile',
  'profile_outdated',
  'storage_failed',
]
const CHESSCOM_ID = /^[0-9]{1,20}$/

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
    const error = await safeErrorCode(response)
    if (response.status === 401 || error === 'not_connected') {
      throw new AutomaticAnalysisError('not_connected')
    }
    if (error === 'automatic_analysis_busy') throw new AutomaticAnalysisError('busy')
    throw new AutomaticAnalysisError('unavailable')
  }
  return parseAutomaticStatus(await response.json() as unknown)
}

async function safeErrorCode(response: Response) {
  try {
    const body: unknown = await response.json()
    return isRecord(body) && typeof body.error === 'string' && body.error.length <= 64 ? body.error : null
  } catch {
    return null
  }
}

function optional<T extends string>(value: unknown, options: readonly T[]): T | null | undefined {
  if (value === null || value === undefined) return null
  return isOneOf(value, options) ? value : undefined
}

export function parseAutomaticStatus(value: unknown): AutomaticStatus {
  if (!isRecord(value)) throw new AutomaticAnalysisError('unavailable')
  const pass = optional(value.pass, PASSES)
  const waitReason = optional(value.waitReason, WAIT_REASONS)
  const problem = optional(value.problem, PROBLEMS)
  const resumesAt = value.resumesAt === null || value.resumesAt === undefined
    ? null
    : typeof value.resumesAt === 'string' ? new Date(value.resumesAt) : undefined
  const currentGameId = value.currentGameId === null || value.currentGameId === undefined
    ? null
    : typeof value.currentGameId === 'string' && CHESSCOM_ID.test(value.currentGameId)
      ? value.currentGameId
      : undefined
  if (
    !isOneOf(value.state, STATES) ||
    !isCount(value.eligible) ||
    !isCount(value.analyzed) ||
    !isCount(value.skipped) ||
    !isCount(value.judged) ||
    !isCount(value.total) ||
    pass === undefined ||
    waitReason === undefined ||
    problem === undefined ||
    resumesAt === undefined ||
    (resumesAt !== null && Number.isNaN(resumesAt.getTime())) ||
    currentGameId === undefined
  ) {
    throw new AutomaticAnalysisError('unavailable')
  }
  return {
    state: value.state,
    eligible: value.eligible,
    analyzed: value.analyzed,
    skipped: value.skipped,
    currentGameId,
    pass,
    judged: value.judged,
    total: value.total,
    waitReason,
    resumesAt,
    problem,
  }
}
