import type {
  CheckResponse,
  CompactionResponse,
  CorpusResponse,
  FilterResponse,
  ImportResponse,
  IssueResponse,
  LevelResponse,
  Phase,
  PreviewResponse,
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
/** Which Puzzles the library keeps; `highRating` is exclusive, and both ratings are null for all. */
export type LibraryFilter = FilterResponse
export type LibraryPreview = PreviewResponse
/** The automatic level: the Lichess puzzle rating the library follows, once Lichess gave one. */
export type LibraryLevel = LevelResponse
/** A filter to store; `automatic` follows the Lichess puzzle rating instead of its ratings. */
export type LibraryChoice = LibraryFilter & { automatic: boolean }

export type CorpusFailure =
  | 'not_connected'
  | 'session_unavailable'
  | 'update_check_failed'
  | 'import_running'
  | 'compaction_running'
  | 'filter_needed'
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
  'filter_needed',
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

/** Without a filter, resumes the import or downloads the checked update with the saved one. */
export function startCorpusImport(filter?: LibraryChoice): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/imports', filter === undefined ? { method: 'POST' } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(filter),
  })
}

export function previewLibrary(filter: LibraryFilter, signal?: AbortSignal): Promise<LibraryPreview> {
  const query = new URLSearchParams()
  if (filter.lowRating !== null) query.set('lowRating', String(filter.lowRating))
  if (filter.highRating !== null) query.set('highRating', String(filter.highRating))
  query.set('maxDeviation', String(filter.maxDeviation))
  query.set('minPopularity', String(filter.minPopularity))
  query.set('minPlays', String(filter.minPlays))
  return send<LibraryPreview>(`/api/admin/puzzle-corpus/preview?${query}`, { method: 'GET', signal })
}

/** Reads the connected player's Lichess puzzle rating; a new level then updates the library. */
export function checkPuzzleLevel(): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/level/checks', { method: 'POST' })
}

/** Lets the level follow the current Lichess puzzle rating, even when it is below the best one. */
export function followCurrentRating(): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/level/current-rating', { method: 'POST' })
}

export function cancelCorpusImport(): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/imports/cancel', { method: 'POST' })
}

export function compactDatabase(): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/compactions', { method: 'POST' })
}

async function send<T = CorpusStatus>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...init.headers },
  })
  if (!response.ok) {
    const error = await errorCode(response)
    if (response.status === 401) throw new CorpusRequestError('not_connected')
    if (error !== null && FAILURES.includes(error as CorpusFailure)) {
      throw new CorpusRequestError(error as CorpusFailure)
    }
    throw new CorpusRequestError('puzzle_corpus_unavailable')
  }
  return await response.json() as T
}
