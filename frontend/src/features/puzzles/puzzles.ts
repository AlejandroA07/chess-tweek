import type {
  CategoriesResponse,
  CategoryKind as CategoryKindResponse,
  CategoryResponse,
  FastAttemptResponse,
  FastLadderResponse,
  HintResponse,
  LadderResponse,
  ListCountResponse,
  MasteredResponse,
  PackagesResponse,
  PatternLadderNextResponse,
  PatternLadderPackageResponse,
  PatternLadderProgressResponse,
  PatternResponse,
  PatternsResponse,
  PuzzleAttemptAttemptResponse,
  PuzzleAttemptCompletionResponse,
  PuzzleAttemptMoveResponse,
  PuzzleAttemptSessionResponse,
  RatingPackage,
  RepetitionResponse,
  RevealResponse,
  SessionAttemptResponse,
  SourceResponse,
  StepResponse,
  TrainingList as TrainingListResponse,
  VariationPhase as VariationPhaseResponse,
  VariationPuzzlesNextResponse,
  VariationPuzzlesPackageResponse,
} from '../../shared/api/apiTypes'
import { SERVER_ERROR } from '../../shared/api/trainingErrorCodes'
import { errorCode } from '../../shared/api/responseErrorCode'

// The response shapes are generated from the backend's records (spec 5.4).
export type TrainingList = TrainingListResponse

/** The lists a repetition Practice Session covers; Mastered is practiced by category. */
export type ActiveList = Exclude<TrainingList, 'mastered'>

export type CategoryKind = CategoryKindResponse

/** {@code puzzles} is the category's Puzzles, as counted after the latest import. */
export type PuzzleCategory = CategoryResponse

export type PuzzleAttempt = PuzzleAttemptAttemptResponse

export type ListCount = ListCountResponse

/** {@code categories[].puzzles} is the owner's Mastered count in that category. */
export type MasteredSummary = MasteredResponse

export type PracticeSession = PuzzleAttemptSessionResponse

/** {@code position} is the one-based place of the puzzle in the session's shuffled order. */
export type SessionAttempt = SessionAttemptResponse<PuzzleAttempt>

export type PuzzleCompletion = PuzzleAttemptCompletionResponse

/** The result of one move; {@code C} is the completion shape of the kind of Puzzle. */
export type MoveResult<C> =
  | { outcome: 'correct'; opponentReply: string; wrongMoves: number }
  | { outcome: 'solved'; completion: C; wrongMoves: number }
  | { outcome: 'wrong'; wrongMoves: number }

export type RevealResult<C> = { remainingMoves: string[]; completion: C }

export type PuzzleMoveResult = MoveResult<PuzzleCompletion>

export type PuzzleRevealResult = RevealResult<PuzzleCompletion>

export type PuzzleFailure =
  | 'not_connected'
  | 'session_unavailable'
  | 'no_puzzle_available'
  | 'attempt_finished'
  | 'illegal_move'
  | 'session_complete'
  | 'session_not_found'
  | 'own_puzzle_not_found'
  | 'own_puzzle_classified'
  | 'own_puzzle_not_discarded'
  | 'pattern_not_found'
  | 'ladder_complete'
  | 'unavailable'

export class PuzzleRequestError extends Error {
  constructor(readonly code: PuzzleFailure) {
    super(code)
  }
}

export const LIST_LABELS: Record<TrainingList, string> = {
  hard_to_solve: 'Hard to Solve',
  wrong_moves: 'Wrong Moves',
  worth_repeating: 'Worth Repeating',
  retiring: 'Retiring',
  mastered: 'Mastered',
}

/** Rounds down, so a time under the limit never displays as the limit itself. */
export function seconds(milliseconds: number) {
  const tenths = Math.floor(milliseconds / 100)
  return tenths % 10 === 0 ? `${tenths / 10} s` : `${(tenths / 10).toFixed(1)} s`
}

export const ACTIVE_LISTS: ActiveList[] = ['hard_to_solve', 'wrong_moves', 'worth_repeating', 'retiring']

const base = '/api/training/puzzles'
const KINDS: CategoryKind[] = ['theme', 'opening-family', 'opening-variation']

export async function loadCategories(signal?: AbortSignal): Promise<PuzzleCategory[]> {
  return (await read<CategoriesResponse>(`${base}/categories`, signal)).categories
}

export async function loadListCounts(signal?: AbortSignal): Promise<ListCount[]> {
  return (await read<RepetitionResponse>(`${base}/repetition`, signal)).lists
}

export async function loadMastered(signal?: AbortSignal): Promise<MasteredSummary> {
  return read<MasteredResponse>(`${base}/repetition/mastered`, signal)
}

export async function startListSession(list: ActiveList): Promise<PracticeSession> {
  if (!ACTIVE_LISTS.includes(list)) throw new PuzzleRequestError('unavailable')
  return json<PracticeSession>(await send(`${base}/repetition/${list}/sessions`))
}

export async function startMasteredSession(kind: CategoryKind, key: string): Promise<PracticeSession> {
  if (!KINDS.includes(kind) || !isCategoryKey(key)) throw new PuzzleRequestError('unavailable')
  return json<PracticeSession>(
    await send(`${base}/repetition/mastered/${kind}/${encodeURIComponent(key)}/sessions`))
}

export async function nextSessionPuzzle(sessionId: number): Promise<SessionAttempt> {
  if (!isInteger(sessionId, 1, Number.MAX_SAFE_INTEGER)) throw new PuzzleRequestError('unavailable')
  return json<SessionAttempt>(await send(`${base}/sessions/${sessionId}/attempts`))
}

export async function startRandomPuzzle(): Promise<PuzzleAttempt> {
  return json<PuzzleAttempt>(await send(`${base}/random/attempts`))
}

export async function startCategoryPuzzle(kind: CategoryKind, key: string): Promise<PuzzleAttempt> {
  if (!KINDS.includes(kind) || !isCategoryKey(key)) throw new PuzzleRequestError('unavailable')
  return json<PuzzleAttempt>(await send(`${base}/categories/${kind}/${encodeURIComponent(key)}/attempts`))
}

/** A fixed rating package of a pattern ladder; `high` is exclusive. */
export type RatingPackageKey = RatingPackage

export const RATING_PACKAGES: { key: RatingPackageKey; label: string }[] = [
  { key: 'up-to-1000', label: 'Below 1000' },
  { key: '1000-1400', label: '1000–1399' },
  { key: '1400-1800', label: '1400–1799' },
  { key: '1800-2200', label: '1800–2199' },
  { key: '2200-2600', label: '2200–2599' },
  { key: '2600-plus', label: '2600 and above' },
]

export type LadderPattern = PatternResponse

/** How many puzzles were presented since the package was started or restarted, and the last rating. */
export type LadderProgress = PatternLadderProgressResponse

export type LadderPackage = PatternLadderPackageResponse

export type Ladder = LadderResponse

export type LadderStep = PatternLadderNextResponse | VariationPuzzlesNextResponse

export async function loadLadderPatterns(signal?: AbortSignal): Promise<LadderPattern[]> {
  return (await read<PatternsResponse>(`${base}/ladders`, signal)).patterns
}

export async function loadLadder(pattern: string, signal?: AbortSignal): Promise<Ladder> {
  if (!isCategoryKey(pattern)) throw new PuzzleRequestError('unavailable')
  return read<LadderResponse>(`${base}/ladders/${encodeURIComponent(pattern)}`, signal)
}

export async function nextLadderPuzzle(pattern: string, ratingPackage: RatingPackageKey): Promise<LadderStep> {
  if (!isCategoryKey(pattern) || !isPackageKey(ratingPackage)) throw new PuzzleRequestError('unavailable')
  return json<PatternLadderNextResponse>(
    await send(`${base}/ladders/${encodeURIComponent(pattern)}/${ratingPackage}/attempts`))
}

export async function restartLadder(pattern: string, ratingPackage: RatingPackageKey): Promise<void> {
  if (!isCategoryKey(pattern) || !isPackageKey(ratingPackage)) throw new PuzzleRequestError('unavailable')
  await send(`${base}/ladders/${encodeURIComponent(pattern)}/${ratingPackage}/restart`)
}

/** Moves the place so the package's next puzzle is the one at `position` (1-based). */
export async function jumpInLadder(pattern: string, ratingPackage: RatingPackageKey, position: number): Promise<void> {
  if (!isCategoryKey(pattern) || !isPackageKey(ratingPackage) || !isInteger(position, 1, 100_000_000)) {
    throw new PuzzleRequestError('unavailable')
  }
  await send(`${base}/ladders/${encodeURIComponent(pattern)}/${ratingPackage}/jump`, { position })
}

export type FastLadder = FastLadderResponse

/** A rating step names its range (`ratingHigh` exclusive); a combination step names the other pattern. */
export type FastStep =
  | { kind: 'rating'; ratingLow: number; ratingHigh: number }
  | { kind: 'combination'; key: string; name: string }

export type FastLadderStep = { attempt: PuzzleAttempt; position: number; total: number; step: FastStep }

export async function startFastLadder(pattern: string): Promise<FastLadder> {
  if (!isCategoryKey(pattern)) throw new PuzzleRequestError('unavailable')
  return json<FastLadder>(await send(`${base}/ladders/${encodeURIComponent(pattern)}/fast`))
}

export async function nextFastLadderPuzzle(fastLadderId: number): Promise<FastLadderStep> {
  if (!isInteger(fastLadderId, 1, Number.MAX_SAFE_INTEGER)) throw new PuzzleRequestError('unavailable')
  const value = await json<FastAttemptResponse>(await send(`${base}/ladders/fast/${fastLadderId}/attempts`))
  return { attempt: value.attempt, position: value.position, total: value.total, step: fastStep(value.step) }
}

/** A step carries either the other pattern or a rating range. */
function fastStep(step: StepResponse): FastStep {
  if (step.combinedWith !== null) {
    return { kind: 'combination', key: step.combinedWith.key, name: step.combinedWith.name }
  }
  if (step.ratingLow === null || step.ratingHigh === null) throw new PuzzleRequestError('unavailable')
  return { kind: 'rating', ratingLow: step.ratingLow, ratingHigh: step.ratingHigh }
}

export function isPackageKey(value: unknown): value is RatingPackageKey {
  return RATING_PACKAGES.some((entry) => entry.key === value)
}

export async function submitPuzzleMove(attemptId: number, move: string): Promise<PuzzleMoveResult> {
  return moveResult(await json<PuzzleAttemptMoveResponse<PuzzleCompletion>>(
    await send(`${base}/attempts/${attemptId}/moves`, { move })))
}

/**
 * A move's response as the player reads it: a reply after a correct move, a completion once solved.
 * Shared with the Own Puzzles client, whose completion has its own shape.
 */
export function moveResult<C>(value: PuzzleAttemptMoveResponse<C>): MoveResult<C> {
  if (value.outcome === 'correct' && value.opponentReply !== null) {
    return { outcome: 'correct', opponentReply: value.opponentReply, wrongMoves: value.wrongMoves }
  }
  if (value.outcome === 'solved' && value.completion !== null) {
    return { outcome: 'solved', completion: value.completion, wrongMoves: value.wrongMoves }
  }
  if (value.outcome === 'wrong') return { outcome: 'wrong', wrongMoves: value.wrongMoves }
  throw new PuzzleRequestError('unavailable')
}

export async function requestPuzzleHint(attemptId: number): Promise<string> {
  return (await json<HintResponse>(await send(`${base}/attempts/${attemptId}/hint`))).fromSquare
}

export async function revealPuzzle(attemptId: number): Promise<PuzzleRevealResult> {
  return json<RevealResponse<PuzzleCompletion>>(await send(`${base}/attempts/${attemptId}/reveal`))
}

/** A same-origin JSON read; shared with the Own Puzzles client. */
export async function read<T = unknown>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  })
  await requireResponse(response)
  return json<T>(response)
}

/** The body of a successful response, typed by the backend's record. */
async function json<T>(response: Response): Promise<T> {
  return await response.json() as T
}

/** A same-origin JSON {@code POST}; shared with the Own Puzzles client. */
export async function send(url: string, body?: unknown) {
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  await requireResponse(response)
  return response
}

async function requireResponse(response: Response) {
  if (response.ok) return
  if (response.status === 401) throw new PuzzleRequestError('not_connected')
  const code = await errorCode(response)
  if (code === SERVER_ERROR.sessionUnavailable) throw new PuzzleRequestError('session_unavailable')
  if (code === SERVER_ERROR.noPuzzleAvailable || code === SERVER_ERROR.noNewOwnPuzzles) throw new PuzzleRequestError('no_puzzle_available')
  if (code === SERVER_ERROR.attemptFinished || code === SERVER_ERROR.attemptNotFound) {
    throw new PuzzleRequestError('attempt_finished')
  }
  if (code === SERVER_ERROR.illegalMove) throw new PuzzleRequestError('illegal_move')
  if (code === SERVER_ERROR.sessionComplete) throw new PuzzleRequestError('session_complete')
  if (code === SERVER_ERROR.sessionNotFound) throw new PuzzleRequestError('session_not_found')
  if (code === SERVER_ERROR.ownPuzzleNotFound) throw new PuzzleRequestError('own_puzzle_not_found')
  if (code === SERVER_ERROR.ownPuzzleClassified) throw new PuzzleRequestError('own_puzzle_classified')
  if (code === SERVER_ERROR.ownPuzzleNotDiscarded) throw new PuzzleRequestError('own_puzzle_not_discarded')
  if (code === SERVER_ERROR.patternNotFound) throw new PuzzleRequestError('pattern_not_found')
  if (code === SERVER_ERROR.ladderComplete) throw new PuzzleRequestError('ladder_complete')
  throw new PuzzleRequestError('unavailable')
}

function isCategoryKey(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value)
}

export function isInteger(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= maximum
}

/** The two puzzle packages of a variation on the study page (Stage 10 Part 4c). */
export type VariationPhase = VariationPhaseResponse
export const VARIATION_PHASES: readonly VariationPhase[] = ['opening', 'middlegame']
export type VariationSource = SourceResponse
export type VariationPackage = VariationPuzzlesPackageResponse
export type VariationPackages = PackagesResponse

export async function loadVariationPackages(
  route: { from: string | null; moves: readonly string[] }, signal?: AbortSignal,
): Promise<VariationPackages> {
  const query = new URLSearchParams()
  if (route.from !== null) query.set('from', route.from)
  if (route.moves.length > 0) query.set('moves', route.moves.join(','))
  return read<PackagesResponse>(`/api/study/puzzles?${query}`, signal)
}

function variationPath(source: VariationSource, phase: VariationPhase) {
  if (!isCategoryKey(source.key) || !VARIATION_PHASES.includes(phase)) throw new PuzzleRequestError('unavailable')
  return `/api/study/puzzles/${source.kind}/${encodeURIComponent(source.key)}/${phase}`
}

export async function nextVariationPuzzle(source: VariationSource, phase: VariationPhase): Promise<LadderStep> {
  return json<VariationPuzzlesNextResponse>(await send(`${variationPath(source, phase)}/attempts`))
}

export async function restartVariationPackage(source: VariationSource, phase: VariationPhase): Promise<void> {
  await send(`${variationPath(source, phase)}/restart`)
}
