import type {
  DrillBody,
  FeedbackBody,
  RepertoireTrainerMoveBody,
  RepertoireTrainerSummaryBody,
  ScoreBody,
  TrainerProblem as TrainerProblemResponse,
  TrainerStage as TrainerStageResponse,
  WeakBody,
} from '../../shared/api/apiTypes'
import { SERVER_ERROR } from '../../shared/api/trainingErrorCodes'
import { TrainingRequestError } from '../../shared/api/trainingRequestError'
import { errorCode } from '../../shared/api/responseErrorCode'

// The response shapes are generated from the backend's records (spec 5.4).
export type TrainerStage = TrainerStageResponse

export type TrainerProblem = TrainerProblemResponse

export type TrainerMove = RepertoireTrainerMoveBody

/** A score from the owner's side: centipawns or mate (positive when the owner mates). */
export type TrainerScore = ScoreBody

export type TrainerFeedback = FeedbackBody

/** `line` is the moves (UCI) from the repertoire's start to `fen`. */
export type Drill = DrillBody

export type WeakPosition = WeakBody

export type TrainerSummary = RepertoireTrainerSummaryBody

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
  return await send(`/api/repertoires/${repertoireId}/training`) as Drill
}

export async function loadDrill(sessionId: number, signal?: AbortSignal): Promise<Drill> {
  return await read(`${base(sessionId)}`, signal) as Drill
}

export async function answerMove(sessionId: number, uci: string): Promise<Drill> {
  return await send(`${base(sessionId)}/answer`, { uci }) as Drill
}

export async function proceed(sessionId: number): Promise<Drill> {
  return await send(`${base(sessionId)}/proceed`) as Drill
}

export async function acceptBetterMove(sessionId: number, uci: string): Promise<Drill> {
  return await send(`${base(sessionId)}/better-move`, { uci }) as Drill
}

export async function stopTraining(sessionId: number): Promise<Drill> {
  return await send(`${base(sessionId)}/stop`) as Drill
}

export async function loadSummary(sessionId: number, signal?: AbortSignal): Promise<TrainerSummary> {
  return await read(`${base(sessionId)}/summary`, signal) as TrainerSummary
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
  const code = await errorCode(response)
  const known = typeof code === 'string' ? ERRORS[code] : undefined
  if (known !== undefined) throw new TrainerRequestError(known)
  if (code === SERVER_ERROR.sessionUnavailable) throw new TrainerRequestError('session_unavailable')
  if (response.status === 400) throw new TrainerRequestError('invalid')
  throw new TrainerRequestError('unavailable')
}
