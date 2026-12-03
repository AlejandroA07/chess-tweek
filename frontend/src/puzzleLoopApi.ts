import type { GameSource } from './gameRef'
import type { Answer, ExerciseKind, HelpLevel, MoveResult, SelfAssessment, Step } from './thinkingPracticeApi'
import { TrainingRequestError } from './trainingRequestError'
import { SERVER_ERROR } from './trainingErrorCodes'

export type RatingRange = { min: number; max: number }

export type LoopOverview = {
  ownPuzzlePositions: number
  ordinaryPositions: number
  libraryAvailable: boolean
  defaultRange: RatingRange
  ratingLimits: { lowest: number; highest: number; minSpan: number }
  counts: {
    finishedExercises: number
    committedDecisions: number
    independentCheckedAnswers: number
    notSure: number
  }
  openExerciseId: number | null
}

/** One decision to answer; nothing in it hints at the source or the answer. */
export type LoopExercise = {
  exerciseId: number
  decisionIndex: number
  previousFen: string
  lastMove: string
  lastMoveSan: string
  fen: string
  orientation: 'white' | 'black'
  kind: ExerciseKind
  tryAgain: boolean
  range: RatingRange
}

export type LoopSource = {
  kind: 'own_puzzle' | 'ordinary' | 'library'
  gameSource: GameSource | null
  gameId: string | null
  ply: number | null
  label: string | null
  phase: string | null
  openingName: string | null
  puzzleId: string | null
  rating: number | null
  themes: string[]
  gameUrl: string | null
}

export type LoopFeedback = {
  exerciseId: number
  decisionIndex: number
  move: string | null
  moveSan: string | null
  moveResult: MoveResult
  kind: ExerciseKind
  acceptedMoves: string[]
  acceptedMovesSan: string[]
  referenceLine: string[]
  referenceLineSan: string[]
  next: LoopExercise | null
  source: LoopSource | null
}

export class LoopRequestError extends TrainingRequestError<
  'not_connected' | 'session_unavailable' | 'unavailable' | 'attempt_finished' | 'illegal_move' | 'no_position'
> {}

const base = '/api/training/puzzle-loop'

export async function loadLoopOverview(signal?: AbortSignal): Promise<LoopOverview> {
  const response = await fetch(base, { credentials: 'same-origin', signal })
  await requireResponse(response)
  const value: unknown = await response.json()
  if (
    !isRecord(value) || !isCount(value.ownPuzzlePositions) || !isCount(value.ordinaryPositions) ||
    typeof value.libraryAvailable !== 'boolean' || !isRange(value.defaultRange) ||
    !isRecord(value.ratingLimits) || !isCount(value.ratingLimits.lowest) ||
    !isCount(value.ratingLimits.highest) || !isCount(value.ratingLimits.minSpan) ||
    !isRecord(value.counts) || !isCount(value.counts.finishedExercises) ||
    !isCount(value.counts.committedDecisions) || !isCount(value.counts.independentCheckedAnswers) ||
    !isCount(value.counts.notSure) ||
    !(value.openExerciseId === null || isId(value.openExerciseId))
  ) throw new LoopRequestError('unavailable')
  return {
    ownPuzzlePositions: value.ownPuzzlePositions,
    ordinaryPositions: value.ordinaryPositions,
    libraryAvailable: value.libraryAvailable,
    defaultRange: value.defaultRange,
    ratingLimits: {
      lowest: value.ratingLimits.lowest,
      highest: value.ratingLimits.highest,
      minSpan: value.ratingLimits.minSpan,
    },
    counts: {
      finishedExercises: value.counts.finishedExercises,
      committedDecisions: value.counts.committedDecisions,
      independentCheckedAnswers: value.counts.independentCheckedAnswers,
      notSure: value.counts.notSure,
    },
    openExerciseId: value.openExerciseId,
  }
}

/** The open exercise at its next decision, or null when none is open. */
export async function loadCurrentExercise(): Promise<LoopExercise | null> {
  const response = await fetch(`${base}/current`, { credentials: 'same-origin' })
  await requireResponse(response)
  if (response.status === 204) return null
  return parseExercise(await response.json())
}

/** Starts the next position; the open one, if any, is abandoned. */
export async function startExercise(range: RatingRange): Promise<LoopExercise> {
  const response = await send(`${base}/exercises`, { minRating: range.min, maxRating: range.max })
  return parseExercise(await response.json())
}

export async function tryExerciseAgain(exerciseId: number): Promise<LoopExercise> {
  const response = await send(`${base}/exercises/${exerciseId}/try-again`)
  return parseExercise(await response.json())
}

/** Commits one decision once; its checked moves and line arrive only now. */
export async function commitDecision(
  exercise: LoopExercise,
  helpLevel: HelpLevel,
  answers: Record<Step, Answer>,
  move: string | null,
): Promise<LoopFeedback> {
  const body: Record<string, unknown> = {
    helpLevel,
    answers: Object.fromEntries(Object.entries(answers).map(([step, answer]) => [
      step, answer.notSure ? { text: answer.text, notSure: true } : { text: answer.text },
    ])),
    ...(move === null ? { moveNotSure: true } : { move }),
  }
  const response = await send(
    `${base}/exercises/${exercise.exerciseId}/decisions/${exercise.decisionIndex}`, body)
  return parseFeedback(await response.json())
}

/** The player's own comparison of a committed decision; it never changes the checked move result. */
export async function saveLoopSelfAssessment(
  exercise: { exerciseId: number; decisionIndex: number },
  assessments: Partial<Record<Step, SelfAssessment>>,
) {
  await send(`${base}/exercises/${exercise.exerciseId}/decisions/${exercise.decisionIndex}/self-assessment`,
    { assessments })
}

async function send(url: string, body?: unknown) {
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
  if (response.status === 401) throw new LoopRequestError('not_connected')
  const code = await errorCode(response)
  if (code === SERVER_ERROR.attemptFinished || code === SERVER_ERROR.attemptNotFound) {
    throw new LoopRequestError('attempt_finished')
  }
  if (code === SERVER_ERROR.illegalMove) throw new LoopRequestError('illegal_move')
  if (code === SERVER_ERROR.loopNoPosition) throw new LoopRequestError('no_position')
  if (response.status === 503 && code !== SERVER_ERROR.trainingUnavailable) {
    throw new LoopRequestError('session_unavailable')
  }
  throw new LoopRequestError('unavailable')
}

async function errorCode(response: Response) {
  try {
    const value: unknown = await response.json()
    return isRecord(value) && typeof value.error === 'string' ? value.error : null
  } catch {
    return null
  }
}

function parseExercise(value: unknown): LoopExercise {
  if (
    !isRecord(value) || !isId(value.exerciseId) || !isCount(value.decisionIndex) ||
    !isText(value.previousFen, 120) || !isUci(value.lastMove) || !isText(value.lastMoveSan, 12) ||
    !isText(value.fen, 120) ||
    (value.orientation !== 'white' && value.orientation !== 'black') ||
    (value.kind !== 'assisted' && value.kind !== 'independent') ||
    typeof value.tryAgain !== 'boolean' || !isRange(value.range)
  ) throw new LoopRequestError('unavailable')
  return {
    exerciseId: value.exerciseId,
    decisionIndex: value.decisionIndex,
    previousFen: value.previousFen,
    lastMove: value.lastMove,
    lastMoveSan: value.lastMoveSan,
    fen: value.fen,
    orientation: value.orientation,
    kind: value.kind,
    tryAgain: value.tryAgain,
    range: value.range,
  }
}

function parseFeedback(value: unknown): LoopFeedback {
  if (
    !isRecord(value) || !isId(value.exerciseId) || !isCount(value.decisionIndex) ||
    !(value.move === null || isUci(value.move)) ||
    !(value.moveSan === null || isText(value.moveSan, 12)) ||
    (value.moveResult !== 'checked_answer' && value.moveResult !== 'not_checked' &&
      value.moveResult !== 'not_sure') ||
    (value.kind !== 'assisted' && value.kind !== 'independent') ||
    !isMoveList(value.acceptedMoves) || !isSanList(value.acceptedMovesSan) ||
    value.acceptedMoves.length !== value.acceptedMovesSan.length ||
    !isMoveList(value.referenceLine) || !isSanList(value.referenceLineSan) ||
    value.referenceLine.length !== value.referenceLineSan.length ||
    (value.next === null) === (value.source === null)
  ) throw new LoopRequestError('unavailable')
  return {
    exerciseId: value.exerciseId,
    decisionIndex: value.decisionIndex,
    move: value.move,
    moveSan: value.moveSan,
    moveResult: value.moveResult,
    kind: value.kind,
    acceptedMoves: value.acceptedMoves,
    acceptedMovesSan: value.acceptedMovesSan,
    referenceLine: value.referenceLine,
    referenceLineSan: value.referenceLineSan,
    next: value.next === null ? null : parseExercise(value.next),
    source: value.source === null ? null : parseSource(value.source),
  }
}

function parseSource(value: unknown): LoopSource {
  if (
    !isRecord(value) ||
    (value.kind !== 'own_puzzle' && value.kind !== 'ordinary' && value.kind !== 'library') ||
    !(value.gameSource === null || value.gameSource === 'lichess' || value.gameSource === 'chesscom') ||
    !optionalText(value.gameId, 32) || !(value.ply === null || isCount(value.ply)) ||
    !optionalText(value.label, 20) || !optionalText(value.phase, 20) ||
    !optionalText(value.openingName, 160) || !optionalText(value.puzzleId, 16) ||
    !(value.rating === null || isCount(value.rating)) ||
    !Array.isArray(value.themes) || value.themes.length > 20 ||
    !value.themes.every((theme) => isText(theme, 60)) ||
    !(value.gameUrl === null || (isText(value.gameUrl, 240) && value.gameUrl.startsWith('https://')))
  ) throw new LoopRequestError('unavailable')
  return {
    kind: value.kind,
    gameSource: value.gameSource,
    gameId: value.gameId,
    ply: value.ply,
    label: value.label,
    phase: value.phase,
    openingName: value.openingName,
    puzzleId: value.puzzleId,
    rating: value.rating,
    themes: value.themes,
    gameUrl: value.gameUrl,
  }
}

function isRange(value: unknown): value is RatingRange {
  return isRecord(value) && isCount(value.min) && isCount(value.max) && value.max > value.min
}

function isMoveList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 12 && value.every(isUci)
}

function isSanList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 12 &&
    value.every((entry) => isText(entry, 12))
}

function optionalText(value: unknown, maximum: number): value is string | null {
  return value === null || isText(value, maximum)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maximum
}

function isUci(value: unknown): value is string {
  return typeof value === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(value)
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isId(value: unknown): value is number {
  return isCount(value) && value >= 1
}
