import { isCount, isFen, isOneOf, isRecord, isText, isUci } from './jsonChecks'
import { SERVER_ERROR } from './trainingErrorCodes'
import { TrainingRequestError } from './trainingRequestError'

export type TrainerStage = 'your_move' | 'replay' | 'pending' | 'finished'

export type TrainerProblem =
  | 'engine_no_profile'
  | 'engine_profile_outdated'
  | 'engine_busy'
  | 'engine_unavailable'
  | 'engine_failed'
  | 'lichess_rate_limited'
  | 'lichess_unavailable'

export type TrainerMove = { uci: string; san: string }

/** A score from the owner's side: centipawns or mate (positive when the owner mates). */
export type TrainerScore = { centipawns: number | null; mate: number | null }

export type TrainerFeedback = {
  right: boolean
  played: TrainerMove
  expected: TrainerMove
  playedScore: TrainerScore | null
  expectedScore: TrainerScore | null
  note: string | null
  betterMove: TrainerMove | null
  betterScore: TrainerScore | null
  reply: TrainerMove | null
}

export type Drill = {
  sessionId: number
  repertoireId: number
  repertoireName: string
  color: 'white' | 'black'
  stage: TrainerStage
  startFen: string
  /** The moves (UCI) from the repertoire's start to `fen`. */
  line: string[]
  fen: string
  newLine: boolean
  answered: number
  limit: number
  feedback: TrainerFeedback | null
  problem: TrainerProblem | null
  retryAfterSeconds: number | null
  note: string | null
}

export type WeakPosition = { fen: string; line: string[]; wrong: number; right: number }

export type TrainerSummary = {
  sessionId: number
  repertoireId: number
  finished: boolean
  answered: number
  rightFirst: number
  newPositions: number
  learned: number
  known: number
  weakest: WeakPosition[]
}

export type TrainerFailure =
  | 'not_connected'
  | 'session_unavailable'
  | 'unavailable'
  | 'invalid'
  | 'not_found'
  | 'repertoire_not_found'
  | 'finished'
  | 'stale'
  | 'illegal_move'
  | 'no_better_move'

export class TrainerRequestError extends TrainingRequestError<TrainerFailure> {}

/** The page for a training session. */
export function trainerHref(sessionId: number) {
  return `#/openings/repertoires/training/${sessionId}`
}

export async function startTraining(repertoireId: number): Promise<Drill> {
  return parseDrill(await send(`/api/repertoires/${repertoireId}/training`))
}

export async function loadDrill(sessionId: number, signal?: AbortSignal): Promise<Drill> {
  return parseDrill(await read(`${base(sessionId)}`, signal))
}

export async function answerMove(sessionId: number, uci: string): Promise<Drill> {
  return parseDrill(await send(`${base(sessionId)}/answer`, { uci }))
}

export async function proceed(sessionId: number): Promise<Drill> {
  return parseDrill(await send(`${base(sessionId)}/proceed`))
}

export async function acceptBetterMove(sessionId: number, uci: string): Promise<Drill> {
  return parseDrill(await send(`${base(sessionId)}/better-move`, { uci }))
}

export async function stopTraining(sessionId: number): Promise<Drill> {
  return parseDrill(await send(`${base(sessionId)}/stop`))
}

export async function loadSummary(sessionId: number, signal?: AbortSignal): Promise<TrainerSummary> {
  const value = await read(`${base(sessionId)}/summary`, signal)
  if (
    !isRecord(value) || !isCount(value.sessionId) || !isCount(value.repertoireId) || typeof value.finished !== 'boolean' ||
    !isCount(value.answered) || !isCount(value.rightFirst) || !isCount(value.newPositions) || !isCount(value.learned) ||
    !isCount(value.known) || !Array.isArray(value.weakest) || value.weakest.length > 20
  ) {
    throw malformedResponse()
  }
  return {
    sessionId: value.sessionId,
    repertoireId: value.repertoireId,
    finished: value.finished,
    answered: value.answered,
    rightFirst: value.rightFirst,
    newPositions: value.newPositions,
    learned: value.learned,
    known: value.known,
    weakest: value.weakest.map(parseWeak),
  }
}

function base(sessionId: number) {
  return `/api/repertoire-training/${sessionId}`
}

async function read(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal })
  await requireResponse(response)
  return response.json()
}

async function send(url: string, body?: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  await requireResponse(response)
  return response.json()
}

const ERRORS: Record<string, TrainerFailure> = {
  [SERVER_ERROR.repertoireSessionNotFound]: 'not_found',
  [SERVER_ERROR.repertoireNotFound]: 'repertoire_not_found',
  [SERVER_ERROR.repertoireSessionFinished]: 'finished',
  [SERVER_ERROR.repertoireSessionStale]: 'stale',
  [SERVER_ERROR.illegalMove]: 'illegal_move',
  [SERVER_ERROR.noBetterMove]: 'no_better_move',
}

async function requireResponse(response: Response) {
  if (response.ok) return
  if (response.status === 401) throw new TrainerRequestError('not_connected')
  let code: unknown = null
  try {
    const body: unknown = await response.json()
    code = isRecord(body) ? body.error : null
  } catch {
    code = null
  }
  const known = typeof code === 'string' ? ERRORS[code] : undefined
  if (known !== undefined) throw new TrainerRequestError(known)
  if (code === SERVER_ERROR.sessionUnavailable) throw new TrainerRequestError('session_unavailable')
  if (response.status === 400) throw new TrainerRequestError('invalid')
  throw new TrainerRequestError('unavailable')
}

/** A response that is not the shape the server sends: shown as the local service being unavailable. */
function malformedResponse() {
  return new TrainerRequestError('unavailable')
}

const SAN = /^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?)[+#]?$/
const STAGES = ['your_move', 'replay', 'pending', 'finished'] as const
const PROBLEMS = [
  'engine_no_profile', 'engine_profile_outdated', 'engine_busy', 'engine_unavailable', 'engine_failed',
  'lichess_rate_limited', 'lichess_unavailable',
] as const

function parseMove(value: unknown): TrainerMove | null {
  if (value === null || value === undefined) return null
  if (!isRecord(value) || !isUci(value.uci) || typeof value.san !== 'string' || !SAN.test(value.san)) throw malformedResponse()
  return { uci: value.uci, san: value.san }
}

function requiredMove(value: unknown): TrainerMove {
  const move = parseMove(value)
  if (move === null) throw malformedResponse()
  return move
}

function parseScore(value: unknown): TrainerScore | null {
  if (value === null || value === undefined) return null
  const centipawns = isRecord(value) ? value.centipawns : undefined
  const mate = isRecord(value) ? value.mate : undefined
  const whole = (part: unknown) => typeof part === 'number' && Number.isSafeInteger(part) && Math.abs(part) <= 100_000
  if (!isRecord(value) || (centipawns === null || centipawns === undefined) === (mate === null || mate === undefined) ||
    !(centipawns === null || centipawns === undefined || whole(centipawns)) ||
    !(mate === null || mate === undefined || whole(mate))) {
    throw malformedResponse()
  }
  return { centipawns: whole(centipawns) ? centipawns as number : null, mate: whole(mate) ? mate as number : null }
}

function parseNote(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (!isText(value, 4000)) throw malformedResponse()
  return value
}

function parseFeedback(value: unknown): TrainerFeedback | null {
  if (value === null || value === undefined) return null
  if (!isRecord(value) || typeof value.right !== 'boolean') throw malformedResponse()
  return {
    right: value.right,
    played: requiredMove(value.played),
    expected: requiredMove(value.expected),
    playedScore: parseScore(value.playedScore),
    expectedScore: parseScore(value.expectedScore),
    note: parseNote(value.note),
    betterMove: parseMove(value.betterMove),
    betterScore: parseScore(value.betterScore),
    reply: parseMove(value.reply),
  }
}

export function parseDrill(value: unknown): Drill {
  if (
    !isRecord(value) || !isCount(value.sessionId) || !isCount(value.repertoireId) || !isText(value.repertoireName, 80) ||
    !isOneOf(value.color, ['white', 'black'] as const) || !isOneOf(value.stage, STAGES) || !isFen(value.startFen) ||
    !Array.isArray(value.line) || value.line.length > 200 || !value.line.every(isUci) || !isFen(value.fen) ||
    typeof value.newLine !== 'boolean' || !isCount(value.answered) || !isCount(value.limit) ||
    !(value.problem === null || value.problem === undefined || isOneOf(value.problem, PROBLEMS)) ||
    !(value.retryAfterSeconds === null || value.retryAfterSeconds === undefined || isCount(value.retryAfterSeconds))
  ) {
    throw malformedResponse()
  }
  return {
    sessionId: value.sessionId,
    repertoireId: value.repertoireId,
    repertoireName: value.repertoireName,
    color: value.color,
    stage: value.stage,
    startFen: value.startFen,
    line: value.line as string[],
    fen: value.fen,
    newLine: value.newLine,
    answered: value.answered,
    limit: value.limit,
    feedback: parseFeedback(value.feedback),
    problem: isOneOf(value.problem, PROBLEMS) ? value.problem : null,
    retryAfterSeconds: isCount(value.retryAfterSeconds) ? value.retryAfterSeconds : null,
    note: parseNote(value.note),
  }
}

function parseWeak(value: unknown): WeakPosition {
  if (
    !isRecord(value) || !isFen(value.fen) || !Array.isArray(value.line) || value.line.length > 200 ||
    !value.line.every(isUci) || !isCount(value.wrong) || !isCount(value.right)
  ) {
    throw malformedResponse()
  }
  return { fen: value.fen, line: value.line as string[], wrong: value.wrong, right: value.right }
}
