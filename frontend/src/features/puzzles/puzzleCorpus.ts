import type {
  CheckResponse,
  CompactionResponse,
  CorpusResponse,
  ImportResponse,
  IssueResponse,
  Phase,
  StorageResponse,
  StoredResponse,
} from '../../shared/api/apiTypes'
import { errorCode } from '../../shared/api/responseErrorCode'

/** Where the Puzzle library's status is kept, shared by its Settings section and the status panel. */
export const CORPUS_QUERY = ['puzzle-corpus'] as const

// The status's shape is generated from the backend's response records (spec 5.4).
export type CorpusPhase = Phase
export type CorpusStorage = StorageResponse
export type StoredSnapshot = StoredResponse
export type UpdateCheck = CheckResponse
export type CorpusImport = ImportResponse
export type CorpusIssue = IssueResponse
export type CorpusCompaction = CompactionResponse
export type CorpusStatus = CorpusResponse

export type CorpusFailure =
  | 'not_connected'
  | 'session_unavailable'
  | 'update_check_failed'
  | 'import_running'
  | 'compaction_running'
  | 'no_update_available'
  | 'insufficient_disk'
  | 'no_active_import'
  | 'puzzle_corpus_unavailable'

const FAILURES: readonly CorpusFailure[] = [
  'not_connected',
  'session_unavailable',
  'update_check_failed',
  'import_running',
  'compaction_running',
  'no_update_available',
  'insufficient_disk',
  'no_active_import',
]

export class CorpusRequestError extends Error {
  constructor(readonly failure: CorpusFailure) {
    super(failure)
  }
}

const ACTIVE: readonly CorpusPhase[] = ['downloading', 'importing', 'finalizing']

export function isActive(phase: CorpusPhase) {
  return ACTIVE.includes(phase)
}

export function requestCorpusStatus(signal?: AbortSignal): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus', { method: 'GET', signal })
}

export function checkCorpusUpdate(): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/update-checks', { method: 'POST' })
}

export function startCorpusImport(): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/imports', { method: 'POST' })
}

export function cancelCorpusImport(): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/imports/cancel', { method: 'POST' })
}

export function compactDatabase(): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/compactions', { method: 'POST' })
}

async function send(url: string, init: RequestInit): Promise<CorpusStatus> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    const error = await errorCode(response)
    if (response.status === 401) throw new CorpusRequestError('not_connected')
    if (error !== null && FAILURES.includes(error as CorpusFailure)) {
      throw new CorpusRequestError(error as CorpusFailure)
    }
    throw new CorpusRequestError('puzzle_corpus_unavailable')
  }
  return await response.json() as CorpusStatus
}
