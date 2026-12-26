import type {
  CheckResponse,
  CompactionResponse,
  CorpusResponse,
  FeatureKey,
  FeatureRatingResponse,
  FilterResponse,
  ImportResponse,
  IssueResponse,
  LevelResponse,
  Phase,
  PreviewResponse,
  StorageResponse,
  StoredResponse,
  UnusedResponse,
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
export type { FeatureKey }
export type ResetTarget = 'lichess' | 'default'
/** The app's rating, where it comes from, and the ratings the library keeps for it (docs/specs/player-rating.md). */
export type LibraryLevel = LevelResponse
/** A filter to store; `automatic` follows the app's rating instead of its ratings. */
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
  return send('/api/admin/puzzle-corpus/imports', filter === undefined ? { method: 'POST' } : jsonPost(filter))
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

/** Reads the connected player's Lichess puzzle rating, if any, and brings the library to the app's rating. */
export function checkPuzzleLevel(): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/level/checks', { method: 'POST' })
}

/** The ratings com.chesstweek.puzzles.api.PuzzleLevel accepts. */
export const LOWEST_RATING = 400
export const HIGHEST_RATING = 3200
export const DEFAULT_RATING = 1500

/** Whether the library holds only the starter pack that ships with the app. */
export function isStarter(stored: StoredSnapshot | null) {
  return stored?.importerVersion === 'starter-pack-v1'
}

/** Sets the owner's own rating, which overrides Lichess and the default. */
export function chooseRating(rating: number): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/level/rating', jsonPost({ rating }))
}

/** Sets a rating for one feature only; null follows the app's rating again. */
export function chooseFeatureRating(feature: FeatureKey, rating: number | null): Promise<CorpusStatus> {
  return send(`/api/admin/puzzle-corpus/level/features/${feature}`, jsonPost({ rating }))
}

/** One feature's rating and the range it uses now, once the status is read. */
export function featureRating(status: CorpusStatus | undefined, feature: FeatureKey): FeatureRatingResponse | undefined {
  return status?.level.features.find((entry) => entry.feature === feature)
}

/** Goes back to the current Lichess puzzle rating, or to the default. */
export function resetRating(to: ResetTarget): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/level/reset', jsonPost({ to }))
}

function jsonPost(body: object): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

/** Counts the stored puzzles that no feature uses now. */
export function countUnused(signal?: AbortSignal): Promise<UnusedResponse> {
  return send<UnusedResponse>('/api/admin/puzzle-corpus/unused', { method: 'GET', signal })
}

/** Removes them, and then makes the database smaller. */
export function removeUnused(): Promise<CorpusStatus> {
  return send('/api/admin/puzzle-corpus/unused/removals', { method: 'POST' })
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
