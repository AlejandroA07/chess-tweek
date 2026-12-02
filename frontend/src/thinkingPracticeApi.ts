import { SERVER_ERROR } from './trainingErrorCodes'

export const STEPS = ['read', 'choose', 'test', 'verify'] as const
export type Step = (typeof STEPS)[number]
export type Stage = 'worked_example' | 'prediction' | 'full_routine'
export type HelpLevel = 'full' | 'cues' | 'none'
export type MoveResult = 'checked_answer' | 'not_checked' | 'not_sure'
export type ExerciseKind = 'assisted' | 'independent'
export type SelfAssessment = 'matched' | 'partly' | 'missed'

export type RoutineStep = { key: Step; title: string; cue: string; questions: string[] }
export type Theme = { key: string; title: string; description: string }

export type Reference = {
  acceptedMoves: string[]
  acceptedMovesSan: string[]
  referenceLine: string[]
  referenceLineSan: string[]
  steps: Partial<Record<Step, string>>
  summary: string
}

export type PracticePosition = {
  key: string
  theme: string
  stage: Stage
  source: { kind: 'lichess-game' | 'lichess-puzzle'; gameId: string; puzzleId: string | null; ply: number }
  previousFen: string
  lastMove: string
  lastMoveSan: string
  fen: string
  orientation: 'white' | 'black'
  givenSteps: Partial<Record<Step, string>>
  workedReference: Reference | null
}

export type Catalog = {
  version: number
  title: string
  attribution: string
  routine: RoutineStep[]
  themes: Theme[]
  positions: PracticePosition[]
}

export type PositionProgress = {
  exampleViews: number
  committed: number
  independentCheckedAnswers: number
  lastMoveResult: MoveResult | null
  lastKind: ExerciseKind | null
}

export type PracticeProgress = Record<string, PositionProgress>

export type Answer = { text: string; notSure: boolean }

export type Committed = {
  attemptId: number
  move: string | null
  moveSan: string | null
  moveResult: MoveResult
  kind: ExerciseKind
  referenceSeenBefore: boolean
  reference: Reference
}

export class PracticeRequestError extends Error {
  constructor(
    readonly code:
      | 'not_connected'
      | 'session_unavailable'
      | 'unavailable'
      | 'attempt_finished'
      | 'illegal_move'
      | 'withheld',
  ) {
    super(code)
  }
}

export const STAGE_LABELS: Record<Stage, string> = {
  worked_example: 'Worked example',
  prediction: 'Predict the move',
  full_routine: 'Full routine',
}

export const HELP_LABELS: Record<HelpLevel, string> = {
  full: 'Full questions',
  cues: 'Short cues',
  none: 'No prompts',
}

/** Help levels from most to least help; an attempt records the most help it used. */
export const HELP_ORDER: HelpLevel[] = ['full', 'cues', 'none']

const base = '/api/training/thinking-practice'

export async function loadCatalog(signal?: AbortSignal): Promise<Catalog> {
  const response = await fetch(base, { credentials: 'same-origin', signal })
  if (!response.ok) throw new PracticeRequestError('unavailable')
  return parseCatalog(await response.json())
}

export async function loadPracticeProgress(signal?: AbortSignal): Promise<PracticeProgress> {
  const response = await fetch(`${base}/progress`, { credentials: 'same-origin', signal })
  await requireResponse(response)
  const value: unknown = await response.json()
  if (!isRecord(value) || !isRecord(value.positions)) throw new PracticeRequestError('unavailable')
  const progress: PracticeProgress = {}
  for (const [key, entry] of Object.entries(value.positions)) {
    if (!isKey(key) || !isRecord(entry) ||
        !isInteger(entry.exampleViews) || !isInteger(entry.committed) ||
        !isInteger(entry.independentCheckedAnswers) ||
        !(entry.lastMoveResult === null || isMoveResult(entry.lastMoveResult)) ||
        !(entry.lastKind === null || entry.lastKind === 'assisted' || entry.lastKind === 'independent')
    ) throw new PracticeRequestError('unavailable')
    progress[key] = {
      exampleViews: entry.exampleViews,
      committed: entry.committed,
      independentCheckedAnswers: entry.independentCheckedAnswers,
      lastMoveResult: entry.lastMoveResult,
      lastKind: entry.lastKind,
    }
  }
  return progress
}

/** Records reading a worked example. */
export async function recordExampleView(positionKey: string) {
  await send(`${base}/positions/${encodeURIComponent(positionKey)}/views`)
}

/**
 * Starts an attempt with the most help used while answering. It is started only once the
 * response is final; a failed submit can retry with the same attempt.
 */
export async function startAttempt(positionKey: string, helpLevel: HelpLevel): Promise<number> {
  const response = await send(`${base}/positions/${encodeURIComponent(positionKey)}/attempts`, { helpLevel })
  const value: unknown = await response.json()
  if (!isRecord(value) || !isInteger(value.attemptId) || value.attemptId < 1) {
    throw new PracticeRequestError('unavailable')
  }
  return value.attemptId
}

/** Commits the whole response once; the reference arrives only now. */
export async function submitResponse(
  attemptId: number,
  answers: Partial<Record<Step, Answer>>,
  move: string | null,
): Promise<Committed> {
  const body: Record<string, unknown> = {
    answers: Object.fromEntries(Object.entries(answers).map(([step, answer]) => [
      step, answer.notSure ? { text: answer.text, notSure: true } : { text: answer.text },
    ])),
    ...(move === null ? { moveNotSure: true } : { move }),
  }
  const response = await send(`${base}/attempts/${attemptId}/response`, body)
  const value: unknown = await response.json()
  if (
    !isRecord(value) || !isInteger(value.attemptId) ||
    !(value.move === null || isUci(value.move)) ||
    !(value.moveSan === null || isText(value.moveSan, 12)) ||
    !isMoveResult(value.moveResult) ||
    (value.kind !== 'assisted' && value.kind !== 'independent') ||
    typeof value.referenceSeenBefore !== 'boolean'
  ) throw new PracticeRequestError('unavailable')
  return {
    attemptId: value.attemptId,
    move: value.move,
    moveSan: value.moveSan,
    moveResult: value.moveResult,
    kind: value.kind,
    referenceSeenBefore: value.referenceSeenBefore,
    reference: parseReference(value.reference),
  }
}

/** The reference of a position this account already answered. */
export async function loadReference(positionKey: string): Promise<Reference> {
  const response = await fetch(`${base}/positions/${encodeURIComponent(positionKey)}/reference`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  await requireResponse(response)
  return parseReference(await response.json())
}

/** The player's own comparison with the reference; it never changes the checked move result. */
export async function saveSelfAssessment(
  attemptId: number,
  assessments: Partial<Record<Step, SelfAssessment>>,
) {
  await send(`${base}/attempts/${attemptId}/self-assessment`, { assessments })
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
  if (response.status === 401) throw new PracticeRequestError('not_connected')
  const code = await errorCode(response)
  if (code === SERVER_ERROR.attemptFinished || code === SERVER_ERROR.attemptNotFound) {
    throw new PracticeRequestError('attempt_finished')
  }
  if (code === SERVER_ERROR.illegalMove) throw new PracticeRequestError('illegal_move')
  if (code === SERVER_ERROR.practiceReferenceWithheld) throw new PracticeRequestError('withheld')
  if (response.status === 503 && code !== SERVER_ERROR.trainingUnavailable) {
    throw new PracticeRequestError('session_unavailable')
  }
  throw new PracticeRequestError('unavailable')
}

async function errorCode(response: Response) {
  try {
    const value: unknown = await response.json()
    return isRecord(value) && typeof value.error === 'string' ? value.error : null
  } catch {
    return null
  }
}

function parseCatalog(value: unknown): Catalog {
  if (
    !isRecord(value) || value.key !== 'thinking-practice' ||
    !isInteger(value.version) || !isText(value.title, 100) || !isText(value.attribution, 400) ||
    !Array.isArray(value.routine) || value.routine.length !== STEPS.length ||
    !Array.isArray(value.themes) || value.themes.length < 1 || value.themes.length > 8 ||
    !Array.isArray(value.positions) || value.positions.length < 1 || value.positions.length > 60
  ) throw new PracticeRequestError('unavailable')
  const routine = value.routine.map((step, index): RoutineStep => {
    if (!isRecord(step) || step.key !== STEPS[index] || !isText(step.title, 40) ||
        !isText(step.cue, 80) || !Array.isArray(step.questions) || step.questions.length < 1 ||
        !step.questions.every((question) => isText(question, 200))) {
      throw new PracticeRequestError('unavailable')
    }
    return { key: STEPS[index], title: step.title, cue: step.cue, questions: step.questions }
  })
  const themes = value.themes.map((theme): Theme => {
    if (!isRecord(theme) || !isKey(theme.key) || !isText(theme.title, 80) ||
        !isText(theme.description, 200)) throw new PracticeRequestError('unavailable')
    return { key: theme.key, title: theme.title, description: theme.description }
  })
  return {
    version: value.version,
    title: value.title,
    attribution: value.attribution,
    routine,
    themes,
    positions: value.positions.map(parsePosition),
  }
}

function parsePosition(value: unknown): PracticePosition {
  if (
    !isRecord(value) || !isKey(value.key) || !isKey(value.theme) ||
    (value.stage !== 'worked_example' && value.stage !== 'prediction' && value.stage !== 'full_routine') ||
    !isRecord(value.source) ||
    (value.source.kind !== 'lichess-game' && value.source.kind !== 'lichess-puzzle') ||
    typeof value.source.gameId !== 'string' || !/^[A-Za-z0-9]{8}$/.test(value.source.gameId) ||
    !(value.source.puzzleId === null || (typeof value.source.puzzleId === 'string' &&
      /^[A-Za-z0-9]{5,8}$/.test(value.source.puzzleId))) ||
    !isInteger(value.source.ply) ||
    !isText(value.previousFen, 120) || !isUci(value.lastMove) || !isText(value.lastMoveSan, 12) ||
    !isText(value.fen, 120) ||
    (value.orientation !== 'white' && value.orientation !== 'black')
  ) throw new PracticeRequestError('unavailable')
  return {
    key: value.key,
    theme: value.theme,
    stage: value.stage,
    source: {
      kind: value.source.kind,
      gameId: value.source.gameId,
      puzzleId: value.source.puzzleId,
      ply: value.source.ply,
    },
    previousFen: value.previousFen,
    lastMove: value.lastMove,
    lastMoveSan: value.lastMoveSan,
    fen: value.fen,
    orientation: value.orientation,
    givenSteps: parseSteps(value.givenSteps),
    workedReference: value.workedReference === null || value.workedReference === undefined
      ? null
      : parseReference(value.workedReference),
  }
}

function parseReference(value: unknown): Reference {
  if (
    !isRecord(value) ||
    !isMoveList(value.acceptedMoves) || !isSanList(value.acceptedMovesSan) ||
    value.acceptedMoves.length !== value.acceptedMovesSan.length ||
    !isMoveList(value.referenceLine) || !isSanList(value.referenceLineSan) ||
    value.referenceLine.length !== value.referenceLineSan.length ||
    !isText(value.summary, 300)
  ) throw new PracticeRequestError('unavailable')
  return {
    acceptedMoves: value.acceptedMoves,
    acceptedMovesSan: value.acceptedMovesSan,
    referenceLine: value.referenceLine,
    referenceLineSan: value.referenceLineSan,
    steps: parseSteps(value.steps),
    summary: value.summary,
  }
}

function parseSteps(value: unknown): Partial<Record<Step, string>> {
  if (!isRecord(value)) throw new PracticeRequestError('unavailable')
  const steps: Partial<Record<Step, string>> = {}
  for (const [key, text] of Object.entries(value)) {
    const step = STEPS.find((candidate) => candidate === key)
    if (step === undefined || !isText(text, 600)) throw new PracticeRequestError('unavailable')
    steps[step] = text
  }
  return steps
}

function isMoveResult(value: unknown): value is MoveResult {
  return value === 'checked_answer' || value === 'not_checked' || value === 'not_sure'
}

function isMoveList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 12 && value.every(isUci)
}

function isSanList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 12 &&
    value.every((entry) => isText(entry, 12))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maximum
}

function isKey(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
}

function isUci(value: unknown): value is string {
  return typeof value === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(value)
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}
