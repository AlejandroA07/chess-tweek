import { parseGame as parseCatalogGame, type CatalogGame } from '../games/gameCatalog'
import type { GameRef } from '../games/gameRef'
import { STEPS, type Answer, type HelpLevel, type Step } from './thinkingPracticeApi'
import { SERVER_ERROR } from '../../shared/api/trainingErrorCodes'
import { TrainingRequestError } from '../../shared/api/trainingRequestError'

export type Side = 'white' | 'black'
export type Phase = 'owner_to_move' | 'engine_to_move' | 'finished'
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
  /** White's expected score after the move, 0 to 2000, from Stockfish's win, draw, and loss chances. */
  whiteExpectedAfter: number
  /** Stockfish's score after the move from White's side, centipawns or mate; both null when the move ended the game or none was kept. */
  whiteCpAfter: number | null
  whiteMateAfter: number | null
  bestLine: string[]
  bestLineSan: string[]
  answerLine: string[]
  answerLineSan: string[]
  /** Stockfish's second choice from the same search, starting with another move; empty when it gave one line only. */
  secondLine: string[]
  secondLineSan: string[]
}

/** {@code review} is null for a retried attempt while the owner reasons again at its position. */
export type Attempt = {
  attemptNumber: number
  move: string
  moveSan: string
  helpLevel: HelpLevel
  state: 'kept' | 'retried'
  answers: Partial<Record<Step, Answer>>
  review: Review | null
}

/** The lowest-ranked common reply that can be chosen, as the server checks it. */
export const MAX_REPLY_RANK = 12

/**
 * Who plays the other side: Stockfish at the game's rating, or the replies Lichess Rapid players
 * rated 1400–1999 play most, at a rank from {@code from} to {@code to} (1 is the most played).
 */
export type Opponent = { kind: 'stockfish' } | { kind: 'common_replies'; from: number; to: number }

/** How a common reply was chosen: its rank among the moves listed, and how many games it was played in. */
export type ReplyChoice = { rank: number; listed: number; games: number }

export type GameMove = {
  ply: number
  move: string
  san: string
  byOwner: boolean
  attempts: Attempt[]
  /** Null for owner, opening, Stockfish, and manual moves. */
  reply: ReplyChoice | null
  /** An opponent move the owner chose (Manual). */
  manual: boolean
  /** The exact position after the move, castling rights and counters included, as the server keeps it. */
  fen: string
}

export type GuidedGame = {
  id: number
  ownerSide: Side
  rating: number
  opponent: Opponent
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
}

/** One of the owner's games to start a Guided Game in, and whether it is a favorite. */
export type StartGame = { game: CatalogGame; favorite: boolean }

/** The most recently analyzed games (at most 10) and the favorites. */
export type StartGames = { recent: StartGame[]; favorites: StartGame[] }

/** The most moves played before a game starts, as the server checks it. */
const MAX_OPENING_PLIES = 200

export type SavedGame = {
  id: number
  title: string | null
  ownerSide: Side
  rating: number
  opponent: Opponent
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
  | 'game_not_found'
  | 'lichess_rate_limited'
  | 'lichess_unavailable'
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
export async function startGame(side: Side, rating: number, opponent: Opponent): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games`, { side, rating, opponent })).json())
}

/** Starts a game in one of the owner's games after its first {@code ply} moves, as their own colour. */
export async function startFromGame(game: GameRef, ply: number, rating: number, opponent: Opponent): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games`, {
    rating, game: { source: game.source, id: game.id }, ply, opponent,
  })).json())
}

/** The owner's games to start from: the most recently analyzed and the favorites. */
export async function loadStartGames(signal?: AbortSignal): Promise<StartGames> {
  const response = await fetch(`${base}/start-games`, { credentials: 'same-origin', signal })
  await requireResponse(response)
  const value: unknown = await response.json()
  if (!isRecord(value) || !Array.isArray(value.recent) || value.recent.length > 10 ||
      !Array.isArray(value.favorites) || value.favorites.length > 200) throw new GameRequestError('unavailable')
  return { recent: value.recent.map(parseStartGame), favorites: value.favorites.map(parseStartGame) }
}

export async function loadGame(id: number): Promise<GuidedGame> {
  const response = await fetch(`${base}/games/${id}`, { credentials: 'same-origin' })
  await requireResponse(response)
  return parseGame(await response.json())
}

/** Commits the checklist and the move. The server judges it and keeps it with the judgement. */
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

/** Takes back the owner's move at {@code ply} and every move after it. */
export async function takeBack(game: GuidedGame, ply: number): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games/${game.id}/moves/${ply}/take-back`)).json())
}

/**
 * Asks for the opponent's move: a common reply, or Stockfish's at {@code rating} where none was
 * played. The opponent and rating are kept for the rest of the game.
 */
export async function requestReply(game: GuidedGame, opponent: Opponent, rating: number): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games/${game.id}/replies/${game.ply}`, { opponent, rating })).json())
}

/** Plays the opponent's move the owner chose (Manual). */
export async function chooseReply(game: GuidedGame, move: string): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games/${game.id}/replies/${game.ply}`, { move })).json())
}

/** Gives the owner the other side from the current position. */
export async function switchSide(game: GuidedGame): Promise<GuidedGame> {
  return parseGame(await (await send('POST', `${base}/games/${game.id}/side/${game.ply}`)).json())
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
  [SERVER_ERROR.gameNotFound]: 'game_not_found',
  [SERVER_ERROR.lichessRateLimited]: 'lichess_rate_limited',
  [SERVER_ERROR.lichessUnavailable]: 'lichess_unavailable',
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

const PHASES: Phase[] = ['owner_to_move', 'engine_to_move', 'finished']
const RESULTS: GameResult[] = ['white_wins', 'black_wins', 'draw', 'stopped']
const ENDINGS: Ending[] = [
  'checkmate', 'stalemate', 'insufficient_material', 'threefold_repetition', 'fifty_move_rule', 'move_limit', 'stopped',
]

function parseGame(value: unknown): GuidedGame {
  if (
    !isRecord(value) || !isId(value.id) || !isSide(value.ownerSide) || !isCount(value.rating) ||
    !isOpponent(value.opponent) || typeof value.saved !== 'boolean' || !(value.title === null || isText(value.title, TITLE_MAX_LENGTH)) ||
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
  const moves = value.moves.map(parseMove)
  return {
    id: value.id,
    ownerSide: value.ownerSide,
    rating: value.rating,
    opponent: opponentOf(value.opponent),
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
    moves,
    retriedHere: value.retriedHere.map(parseAttempt),
  }
}

function parseMove(value: unknown): GameMove {
  if (!isRecord(value) || !isCount(value.ply) || !isUci(value.move) || !isText(value.san, 12) ||
      typeof value.byOwner !== 'boolean' || !Array.isArray(value.attempts) || value.attempts.length > 50 ||
      !isText(value.fen, 120)) {
    throw new GameRequestError('unavailable')
  }
  return {
    ply: value.ply,
    move: value.move,
    san: value.san,
    byOwner: value.byOwner,
    attempts: value.attempts.map(parseAttempt),
    reply: value.reply === null || value.reply === undefined ? null : parseReply(value.reply, value.byOwner),
    manual: value.manual === true,
    fen: value.fen,
  }
}

function parseReply(value: unknown, byOwner: boolean): ReplyChoice {
  if (byOwner || !isRecord(value) || !isCount(value.listed) || value.listed > MAX_REPLY_RANK ||
      !isCount(value.rank) || value.rank < 1 || value.rank > value.listed || !isCount(value.games) || value.games < 1) {
    throw new GameRequestError('unavailable')
  }
  return { rank: value.rank, listed: value.listed, games: value.games }
}

function isOpponent(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (value.kind === 'stockfish') return value.from === null && value.to === null
  return value.kind === 'common_replies' && isCount(value.from) && isCount(value.to) &&
    value.from >= 1 && value.from <= value.to && value.to <= MAX_REPLY_RANK
}

/** An opponent already checked with {@link isOpponent}. */
function opponentOf(value: unknown): Opponent {
  const checked = value as { kind: Opponent['kind']; from: number; to: number }
  return checked.kind === 'stockfish' ? { kind: 'stockfish' } : { kind: 'common_replies', from: checked.from, to: checked.to }
}

function parseAttempt(value: unknown): Attempt {
  if (
    !isRecord(value) || !isCount(value.attemptNumber) || !isUci(value.move) || !isText(value.moveSan, 12) ||
    (value.helpLevel !== 'full' && value.helpLevel !== 'cues' && value.helpLevel !== 'none') ||
    (value.state !== 'kept' && value.state !== 'retried') ||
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
    !Number.isInteger(value.whiteExpectedAfter) || (value.whiteExpectedAfter as number) < 0 || (value.whiteExpectedAfter as number) > 2000 ||
    !isOptionalInteger(value.whiteCpAfter) || !isOptionalInteger(value.whiteMateAfter) ||
    (value.whiteCpAfter !== null && value.whiteCpAfter !== undefined && value.whiteMateAfter !== null && value.whiteMateAfter !== undefined) ||
    !isMoves(value.bestLine, 1) || !isSans(value.bestLineSan, value.bestLine.length) ||
    !isMoves(value.answerLine, 0) || !isSans(value.answerLineSan, value.answerLine.length) ||
    !isMoves(value.secondLine, 0) || !isSans(value.secondLineSan, value.secondLine.length) ||
    (value.secondLine.length > 0 && value.secondLine[0] === value.bestLine[0])
  ) throw new GameRequestError('unavailable')
  return {
    label: value.label,
    mateEvent: value.mateEvent,
    lossPercentagePoints: value.lossPercentagePoints,
    whiteExpectedAfter: value.whiteExpectedAfter as number,
    whiteCpAfter: (value.whiteCpAfter ?? null) as number | null,
    whiteMateAfter: (value.whiteMateAfter ?? null) as number | null,
    bestLine: value.bestLine,
    bestLineSan: value.bestLineSan,
    answerLine: value.answerLine,
    answerLineSan: value.answerLineSan,
    secondLine: value.secondLine,
    secondLineSan: value.secondLineSan,
  }
}

function parseStartGame(value: unknown): StartGame {
  if (!isRecord(value) || typeof value.favorite !== 'boolean') throw new GameRequestError('unavailable')
  try {
    return { game: parseCatalogGame(value.game), favorite: value.favorite }
  } catch {
    throw new GameRequestError('unavailable')
  }
}

function parseSaved(value: unknown): SavedGame {
  if (
    !isRecord(value) || !isId(value.id) || !(value.title === null || isText(value.title, TITLE_MAX_LENGTH)) ||
    !isSide(value.ownerSide) || !isCount(value.rating) || !isOpponent(value.opponent) || !isCount(value.plies) ||
    !isOneOf(value.phase, PHASES) || !(value.result === null || isOneOf(value.result, RESULTS)) ||
    !isCount(value.inaccuracies) || !isCount(value.mistakes) || !isCount(value.blunders) ||
    !isCount(value.retries) || !isCount(value.savedAtMs)
  ) throw new GameRequestError('unavailable')
  return {
    id: value.id,
    title: value.title,
    ownerSide: value.ownerSide,
    rating: value.rating,
    opponent: opponentOf(value.opponent),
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

/** An integer, or nothing: the server leaves a missing score out or sends null. */
function isOptionalInteger(value: unknown) {
  return value === null || value === undefined || Number.isSafeInteger(value)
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
