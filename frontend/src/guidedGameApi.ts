import { parseJudgedMove, type JudgedMove } from './reviewData'
import { STEPS, type Answer, type HelpLevel, type Step } from './thinkingPracticeApi'
import { SERVER_ERROR } from './trainingErrorCodes'
import { TrainingRequestError } from './trainingRequestError'

export type Side = 'white' | 'black'
export type Phase = 'owner_to_move' | 'review' | 'engine_to_move' | 'finished'
export type GameResult = 'white_wins' | 'black_wins' | 'draw' | 'stopped'
export type Ending =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient_material'
  | 'threefold_repetition'
  | 'fifty_move_rule'
  | 'move_limit'
  | 'stopped'

export type Review = {
  label: 'none' | 'inaccuracy' | 'mistake' | 'blunder'
  mateEvent: 'none' | 'missed_mate' | 'allowed_mate'
  lossPercentagePoints: number
  bestLine: string[]
  bestLineSan: string[]
  answerLine: string[]
  answerLineSan: string[]
}

/** {@code review} is null for a retried attempt while the owner reasons again at its position. */
export type Attempt = {
  attemptNumber: number
  move: string
  moveSan: string
  helpLevel: HelpLevel
  state: 'pending' | 'kept' | 'retried'
  answers: Partial<Record<Step, Answer>>
  review: Review | null
}

export type GameMove = { ply: number; move: string; san: string; byOwner: boolean; attempts: Attempt[] }

export type GuidedGame = {
  id: number
  ownerSide: Side
  rating: number
  saved: boolean
  title: string | null
  phase: Phase
  result: GameResult | null
  ending: Ending | null
  startFen: string
  /** The first moves, played before the game began: neither the owner's nor Stockfish's. */
  openingPlies: number
  fen: string
  previousFen: string | null
  lastMove: string | null
  lastMoveSan: string | null
  ply: number
  moves: GameMove[]
  retriedHere: Attempt[]
  pending: Attempt | null
  /** The Game Review's finding for the move under review, for its coach card; only right after the commit. */
  finding: JudgedMove | null
}

/** One of the owner's wrong moves a game can start at; {@code ply} counts from the start of its game. */
export type Mistake = {
  ownPuzzleId: number
  label: 'inaccuracy' | 'mistake' | 'blunder'
  phase: 'opening' | 'middlegame' | 'endgame'
  openingName: string | null
  gameSource: 'lichess' | 'chesscom'
  ply: number
  gamePlayedAtMs: number
}

/** The most moves played before a game starts, as the server checks it. */
const MAX_OPENING_PLIES = 200

export type SavedGame = {
  id: number
  title: string | null
  ownerSide: Side
  rating: number
  plies: number
  phase: Phase
  result: GameResult | null
  inaccuracies: number
  mistakes: number
  blunders: number
  retries: number
  savedAtMs: number
}

export type SavedGames = { ratings: { lowest: number; highest: number; standard: number }; games: SavedGame[] }

export class GameRequestError extends TrainingRequestError<
  | 'not_connected'
  | 'session_unavailable'
  | 'unavailable'
  | 'stale'
  | 'illegal_move'
  | 'not_found'
  | 'too_many'
  | 'engine_busy'
  | 'engine_unavailable'
  | 'engine_failed'
  | 'engine_profile_missing'
  | 'engine_profile_outdated'
  | 'mistake_not_found'
> {}

/** The longest title a saved game may have, as the server checks it. */
export const TITLE_MAX_LENGTH = 120

const base = '/api/training/guided-game'

export async function loadSavedGames(signal?: AbortSignal): Promise<SavedGames> {
  const response = await fetch(`${base}/games`, { credentials: 'same-origin', signal })
  await requireResponse(response)
  const value: unknown = await response.json()
  if (!isRecord(value) || !isRecord(value.ratings) || !isCount(value.ratings.lowest) ||
      !isCount(value.ratings.highest) || !isCount(value.ratings.standard) ||
      !Array.isArray(value.games) || value.games.length > 200) {
    throw new GameRequestError('unavailable')
  }
  return {
    ratings: { lowest: value.ratings.lowest, highest: value.ratings.highest, standard: value.ratings.standard },
    games: value.games.map(parseSaved),
  }
}

/** Starts a game from the standard position as {@code side}. */
export async function startGame(side: Side, rating: number): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games`, { side, rating })).json())
}

/** Starts a game at one of the owner's wrong moves, as the side that made it. */
export async function startFromMistake(ownPuzzleId: number, rating: number): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games`, { rating, ownPuzzleId })).json())
}

/** The owner's wrong moves a game can start at, newest game first. */
export async function loadMistakes(signal?: AbortSignal): Promise<Mistake[]> {
  const response = await fetch(`${base}/mistakes`, { credentials: 'same-origin', signal })
  await requireResponse(response)
  const value: unknown = await response.json()
  if (!Array.isArray(value) || value.length > 500) throw new GameRequestError('unavailable')
  return value.map(parseMistake)
}

export async function loadGame(id: number): Promise<GuidedGame> {
  const response = await fetch(`${base}/games/${id}`, { credentials: 'same-origin' })
  await requireResponse(response)
  return parseGame(await response.json())
}

/**
 * Commits the checklist and the move. The server judges it: a move without an error is kept at
 * once, and an error waits for Keep or Retry.
 */
export async function commitMove(
  game: GuidedGame,
  helpLevel: HelpLevel,
  answers: Record<Step, Answer>,
  move: string,
): Promise<GuidedGame> {
  const body = {
    helpLevel,
    answers: Object.fromEntries(Object.entries(answers).map(([step, answer]) => [
      step, answer.notSure ? { text: answer.text, notSure: true } : { text: answer.text },
    ])),
    move,
  }
  return parseGame(await (await send('POST', `${base}/games/${game.id}/moves/${game.ply}`, body)).json())
}

export async function keepMove(game: GuidedGame): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games/${game.id}/moves/${game.ply}/keep`)).json())
}

export async function retryMove(game: GuidedGame): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games/${game.id}/moves/${game.ply}/retry`)).json())
}

/** Asks Stockfish for its move at the game's rating. */
export async function requestReply(game: GuidedGame): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games/${game.id}/replies/${game.ply}`)).json())
}

export async function stopGame(id: number): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games/${id}/stop`)).json())
}

export async function saveGame(id: number, title: string | null): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games/${id}/save`, title === null ? {} : { title })).json())
}

/** Deletes a game; {@code keepalive} lets the request finish while the page is being left. */
export async function deleteGame(id: number, keepalive = false) {
  await send('DELETE', `${base}/games/${id}`, undefined, keepalive)
}

async function send(method: 'POST' | 'DELETE', url: string, body?: unknown, keepalive = false) {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    keepalive,
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  await requireResponse(response)
  return response
}

const ERRORS: Record<string, GameRequestError['code']> = {
  [SERVER_ERROR.guidedGameStale]: 'stale',
  [SERVER_ERROR.illegalMove]: 'illegal_move',
  [SERVER_ERROR.guidedGameNotFound]: 'not_found',
  [SERVER_ERROR.tooManyGuidedGames]: 'too_many',
  [SERVER_ERROR.engineBusy]: 'engine_busy',
  [SERVER_ERROR.engineUnavailable]: 'engine_unavailable',
  [SERVER_ERROR.engineFailed]: 'engine_failed',
  [SERVER_ERROR.engineProfileMissing]: 'engine_profile_missing',
  [SERVER_ERROR.engineProfileOutdated]: 'engine_profile_outdated',
  [SERVER_ERROR.ownPuzzleNotFound]: 'mistake_not_found',
}

async function requireResponse(response: Response) {
  if (response.ok) return
  if (response.status === 401) throw new GameRequestError('not_connected')
  const code = await errorCode(response)
  const known = code === null ? undefined : ERRORS[code]
  if (known !== undefined) throw new GameRequestError(known)
  if (response.status === 503 && code !== SERVER_ERROR.trainingUnavailable) {
    throw new GameRequestError('session_unavailable')
  }
  throw new GameRequestError('unavailable')
}

async function errorCode(response: Response) {
  try {
    const value: unknown = await response.json()
    return isRecord(value) && typeof value.error === 'string' ? value.error : null
  } catch {
    return null
  }
}

const PHASES: Phase[] = ['owner_to_move', 'review', 'engine_to_move', 'finished']
const RESULTS: GameResult[] = ['white_wins', 'black_wins', 'draw', 'stopped']
const ENDINGS: Ending[] = [
  'checkmate', 'stalemate', 'insufficient_material', 'threefold_repetition', 'fifty_move_rule', 'move_limit', 'stopped',
]

function parseGame(value: unknown): GuidedGame {
  if (
    !isRecord(value) || !isId(value.id) || !isSide(value.ownerSide) || !isCount(value.rating) ||
    typeof value.saved !== 'boolean' || !(value.title === null || isText(value.title, TITLE_MAX_LENGTH)) ||
    !isOneOf(value.phase, PHASES) || !(value.result === null || isOneOf(value.result, RESULTS)) ||
    !(value.ending === null || isOneOf(value.ending, ENDINGS)) ||
    !isText(value.startFen, 120) || !isCount(value.openingPlies) || value.openingPlies > MAX_OPENING_PLIES ||
    !isText(value.fen, 120) ||
    !(value.previousFen === null || isText(value.previousFen, 120)) ||
    !(value.lastMove === null || isUci(value.lastMove)) ||
    !(value.lastMoveSan === null || isText(value.lastMoveSan, 12)) ||
    !isCount(value.ply) || value.openingPlies > value.ply || !Array.isArray(value.moves) || value.moves.length !== value.ply ||
    !Array.isArray(value.retriedHere) || value.retriedHere.length > 50
  ) throw new GameRequestError('unavailable')
  const pending = value.pending === null || value.pending === undefined ? null : parseAttempt(value.pending)
  const finding = value.finding === null || value.finding === undefined ? null : parseFinding(value.finding)
  // A finding only ever comes with the move under review that it judges.
  if (finding !== null && (pending === null || finding.uci !== pending.move)) throw new GameRequestError('unavailable')
  return {
    id: value.id,
    ownerSide: value.ownerSide,
    rating: value.rating,
    saved: value.saved,
    title: value.title,
    phase: value.phase,
    result: value.result,
    ending: value.ending,
    startFen: value.startFen,
    openingPlies: value.openingPlies,
    fen: value.fen,
    previousFen: value.previousFen,
    lastMove: value.lastMove,
    lastMoveSan: value.lastMoveSan,
    ply: value.ply,
    moves: value.moves.map(parseMove),
    retriedHere: value.retriedHere.map(parseAttempt),
    pending,
    finding,
  }
}

/** The longest game whose plies a finding can be numbered with (move 9999 of a FEN). */
const MAX_FINDING_PLY = 20_000

function parseFinding(value: unknown): JudgedMove {
  try {
    return parseJudgedMove(value, MAX_FINDING_PLY)
  } catch {
    throw new GameRequestError('unavailable')
  }
}

function parseMove(value: unknown): GameMove {
  if (!isRecord(value) || !isCount(value.ply) || !isUci(value.move) || !isText(value.san, 12) ||
      typeof value.byOwner !== 'boolean' || !Array.isArray(value.attempts) || value.attempts.length > 50) {
    throw new GameRequestError('unavailable')
  }
  return { ply: value.ply, move: value.move, san: value.san, byOwner: value.byOwner, attempts: value.attempts.map(parseAttempt) }
}

function parseAttempt(value: unknown): Attempt {
  if (
    !isRecord(value) || !isCount(value.attemptNumber) || !isUci(value.move) || !isText(value.moveSan, 12) ||
    (value.helpLevel !== 'full' && value.helpLevel !== 'cues' && value.helpLevel !== 'none') ||
    (value.state !== 'pending' && value.state !== 'kept' && value.state !== 'retried') ||
    !isRecord(value.answers)
  ) throw new GameRequestError('unavailable')
  const answers: Partial<Record<Step, Answer>> = {}
  for (const step of STEPS) {
    const answer = value.answers[step]
    if (answer === undefined) continue
    if (!isRecord(answer) || typeof answer.text !== 'string' || answer.text.length > 1000 ||
        typeof answer.notSure !== 'boolean') throw new GameRequestError('unavailable')
    answers[step] = { text: answer.text, notSure: answer.notSure }
  }
  return {
    attemptNumber: value.attemptNumber,
    move: value.move,
    moveSan: value.moveSan,
    helpLevel: value.helpLevel,
    state: value.state,
    answers,
    review: value.review === null || value.review === undefined ? null : parseReview(value.review),
  }
}

function parseReview(value: unknown): Review {
  if (
    !isRecord(value) ||
    (value.label !== 'none' && value.label !== 'inaccuracy' && value.label !== 'mistake' && value.label !== 'blunder') ||
    (value.mateEvent !== 'none' && value.mateEvent !== 'missed_mate' && value.mateEvent !== 'allowed_mate') ||
    typeof value.lossPercentagePoints !== 'number' || value.lossPercentagePoints < 0 || value.lossPercentagePoints > 100 ||
    !isMoves(value.bestLine, 1) || !isSans(value.bestLineSan, value.bestLine.length) ||
    !isMoves(value.answerLine, 0) || !isSans(value.answerLineSan, value.answerLine.length)
  ) throw new GameRequestError('unavailable')
  return {
    label: value.label,
    mateEvent: value.mateEvent,
    lossPercentagePoints: value.lossPercentagePoints,
    bestLine: value.bestLine,
    bestLineSan: value.bestLineSan,
    answerLine: value.answerLine,
    answerLineSan: value.answerLineSan,
  }
}

function parseMistake(value: unknown): Mistake {
  if (
    !isRecord(value) || !isId(value.ownPuzzleId) ||
    !isOneOf(value.label, ['inaccuracy', 'mistake', 'blunder'] as const) ||
    !isOneOf(value.phase, ['opening', 'middlegame', 'endgame'] as const) ||
    !(value.openingName === null || isText(value.openingName, 160)) ||
    !isOneOf(value.gameSource, ['lichess', 'chesscom'] as const) ||
    !isId(value.ply) || value.ply > 1200 || !isCount(value.gamePlayedAtMs)
  ) throw new GameRequestError('unavailable')
  return {
    ownPuzzleId: value.ownPuzzleId,
    label: value.label,
    phase: value.phase,
    openingName: value.openingName,
    gameSource: value.gameSource,
    ply: value.ply,
    gamePlayedAtMs: value.gamePlayedAtMs,
  }
}

function parseSaved(value: unknown): SavedGame {
  if (
    !isRecord(value) || !isId(value.id) || !(value.title === null || isText(value.title, TITLE_MAX_LENGTH)) ||
    !isSide(value.ownerSide) || !isCount(value.rating) || !isCount(value.plies) ||
    !isOneOf(value.phase, PHASES) || !(value.result === null || isOneOf(value.result, RESULTS)) ||
    !isCount(value.inaccuracies) || !isCount(value.mistakes) || !isCount(value.blunders) ||
    !isCount(value.retries) || !isCount(value.savedAtMs)
  ) throw new GameRequestError('unavailable')
  return {
    id: value.id,
    title: value.title,
    ownerSide: value.ownerSide,
    rating: value.rating,
    plies: value.plies,
    phase: value.phase,
    result: value.result,
    inaccuracies: value.inaccuracies,
    mistakes: value.mistakes,
    blunders: value.blunders,
    retries: value.retries,
    savedAtMs: value.savedAtMs,
  }
}

function isMoves(value: unknown, minimum: number): value is string[] {
  return Array.isArray(value) && value.length >= minimum && value.length <= 8 && value.every(isUci)
}

function isSans(value: unknown, length: number): value is string[] {
  return Array.isArray(value) && value.length === length && value.every((entry) => isText(entry, 12))
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
}

function isSide(value: unknown): value is Side {
  return value === 'white' || value === 'black'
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
