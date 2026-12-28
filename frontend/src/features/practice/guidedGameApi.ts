import type {
  GameResponse,
  GuidedEnding,
  GuidedGameAttemptResponse,
  GuidedGameMoveResponse,
  GuidedGameReplyResponse,
  GuidedGameReviewResponse,
  GuidedGameSavedResponse,
  GuidedGameSummaryResponse,
  GuidedPhase,
  GuidedResult,
  OpponentResponse,
  PlayerColor,
  StartGameResponse,
  StartGamesResponse,
} from '../../shared/api/apiTypes'
import { parseGame as parseCatalogGame, type CatalogGame } from '../games/gameCatalog'
import type { GameRef } from '../games/gameRef'
import type { Answer, HelpLevel, Step } from './thinkingPracticeApi'
import { SERVER_ERROR } from '../../shared/api/trainingErrorCodes'
import { TrainingRequestError } from '../../shared/api/trainingRequestError'
import { errorCode } from '../../shared/api/responseErrorCode'

// The game's shapes are generated from the backend (spec 5.4).
export type Side = PlayerColor
export type Phase = GuidedPhase
export type GameResult = GuidedResult
export type Ending = GuidedEnding

/**
 * Stockfish's judgement of an attempt. `whiteExpectedAfter` is White's expected score after the
 * move, 0 to 2000; `whiteCpAfter` and `whiteMateAfter` are both null when the move ended the game
 * or no score was kept. `secondLine` is empty when Stockfish gave one line only. The label and mate
 * event are kept as text with the game, so their unions are named here.
 */
export type Review = Omit<GuidedGameReviewResponse, 'label' | 'mateEvent'> & {
  label: 'none' | 'inaccuracy' | 'mistake' | 'blunder'
  mateEvent: 'none' | 'missed_mate' | 'allowed_mate'
}

/** {@code review} is null for a retried attempt while the owner reasons again at its position. */
export type Attempt = Omit<GuidedGameAttemptResponse, 'helpLevel' | 'answers' | 'review'> & {
  helpLevel: HelpLevel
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
export type ReplyChoice = GuidedGameReplyResponse

/**
 * `reply` is null for owner, opening, Stockfish, and manual moves; `manual` marks an opponent move
 * the owner chose. `fen` is the exact position after the move, as the server keeps it.
 */
export type GameMove = Omit<GuidedGameMoveResponse, 'attempts'> & { attempts: Attempt[] }

/** `openingPlies` are the first moves, played before the game began: neither the owner's nor Stockfish's. */
export type GuidedGame = Omit<GameResponse, 'opponent' | 'moves' | 'retriedHere'> & {
  opponent: Opponent
  moves: GameMove[]
  retriedHere: Attempt[]
}

/** One of the owner's games to start a Guided Game in, and whether it is a favorite. */
export type StartGame = { game: CatalogGame; favorite: boolean }

/** The most recently analyzed games (at most 10) and the favorites. */
export type StartGames = { recent: StartGame[]; favorites: StartGame[] }

export type SavedGame = Omit<GuidedGameSummaryResponse, 'opponent'> & { opponent: Opponent }

export type SavedGames = Omit<GuidedGameSavedResponse, 'games'> & { games: SavedGame[] }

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
  | 'no_replies_left'
> {}

/** The longest title a saved game may have, as the server checks it. */
export const TITLE_MAX_LENGTH = 120

const base = '/api/training/guided-game'

export async function loadSavedGames(signal?: AbortSignal): Promise<SavedGames> {
  const response = await fetch(`${base}/games`, { credentials: 'same-origin', signal })
  await requireResponse(response)
  const value = await response.json() as GuidedGameSavedResponse
  return { ...value, games: value.games.map((game) => ({ ...game, opponent: opponentOf(game.opponent) })) }
}

/** Starts a game from the standard position as {@code side}. */
export async function startGame(side: Side, rating: number, opponent: Opponent): Promise<GuidedGame> {
  return readGame(await send('POST', `${base}/games`, { side, rating, opponent }))
}

/** Starts a game that already has a line's moves, from {@code from} or, when null, the normal start. */
export async function startLine(
  side: Side, from: string | null, moves: readonly string[], rating: number, opponent: Opponent,
): Promise<GuidedGame> {
  return readGame(await send('POST', `${base}/games`, { side, rating, opponent, ...(from === null ? {} : { from }), moves }))
}

/** Starts a game in one of the owner's games after its first {@code ply} moves, as their own colour. */
export async function startFromGame(game: GameRef, ply: number, rating: number, opponent: Opponent): Promise<GuidedGame> {
  return readGame(await send('POST', `${base}/games`, {
    rating, game: { source: game.source, id: game.id }, ply, opponent,
  }))
}

/** The owner's games to start from: the most recently analyzed and the favorites. */
export async function loadStartGames(signal?: AbortSignal): Promise<StartGames> {
  const response = await fetch(`${base}/start-games`, { credentials: 'same-origin', signal })
  await requireResponse(response)
  const value = await response.json() as StartGamesResponse
  return { recent: value.recent.map(startOption), favorites: value.favorites.map(startOption) }
}

export async function loadGame(id: number): Promise<GuidedGame> {
  const response = await fetch(`${base}/games/${id}`, { credentials: 'same-origin' })
  await requireResponse(response)
  return readGame(response)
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
  return readGame(await send('POST', `${base}/games/${game.id}/moves/${game.ply}`, body))
}

/** Keeps the owner's move without a verdict: Stockfish is not asked. */
export async function playMove(game: GuidedGame, move: string): Promise<GuidedGame> {
  return readGame(await send('POST', `${base}/games/${game.id}/moves/${game.ply}`, { move, verdict: false }))
}

/** Stockfish's verdict on the move already played at {@code ply}, by either side, kept with the game. */
export async function requestVerdict(game: GuidedGame, ply: number): Promise<GuidedGame> {
  return readGame(await send('POST', `${base}/games/${game.id}/moves/${ply}/verdict`))
}

/** Takes back the move at {@code ply}, by either side, and every move after it. */
export async function takeBack(game: GuidedGame, ply: number): Promise<GuidedGame> {
  return readGame(await send('POST', `${base}/games/${game.id}/moves/${ply}/take-back`))
}

/**
 * Asks for the opponent's move: a common reply, or Stockfish's at {@code rating} where none was
 * played. The opponent and rating are kept for the rest of the game. Without {@code stockfish}
 * only a common reply is played, and `no_replies_left` says there is none.
 */
export async function requestReply(
  game: GuidedGame, opponent: Opponent, rating: number, stockfish: boolean,
): Promise<GuidedGame> {
  return readGame(await send('POST', `${base}/games/${game.id}/replies/${game.ply}`,
    stockfish ? { opponent, rating } : { opponent, rating, stockfish }))
}

/** Plays the opponent's move the owner chose (Manual). */
export async function chooseReply(game: GuidedGame, move: string): Promise<GuidedGame> {
  return readGame(await send('POST', `${base}/games/${game.id}/replies/${game.ply}`, { move }))
}

/** Gives the owner the other side from the current position. */
export async function switchSide(game: GuidedGame): Promise<GuidedGame> {
  return readGame(await send('POST', `${base}/games/${game.id}/side/${game.ply}`))
}

export async function stopGame(id: number): Promise<GuidedGame> {
  return readGame(await send('POST', `${base}/games/${id}/stop`))
}

export async function saveGame(id: number, title: string | null): Promise<GuidedGame> {
  return readGame(await send('POST', `${base}/games/${id}/save`, title === null ? {} : { title }))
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
  [SERVER_ERROR.noRepliesLeft]: 'no_replies_left',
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

async function readGame(response: Response): Promise<GuidedGame> {
  return guidedGame(await response.json() as GameResponse)
}

/** The game as the page reads it, its opponent as the union the page switches on. */
function guidedGame(value: GameResponse): GuidedGame {
  return { ...value, opponent: opponentOf(value.opponent) } as GuidedGame
}

function opponentOf(value: OpponentResponse): Opponent {
  if (value.kind === 'stockfish') return { kind: 'stockfish' }
  if (value.from === null || value.to === null) throw new GameRequestError('unavailable')
  return { kind: 'common_replies', from: value.from, to: value.to }
}

/** A game to start from; its card is checked, because the page links to the game. */
function startOption(value: StartGameResponse): StartGame {
  try {
    return { game: parseCatalogGame(value.game), favorite: value.favorite }
  } catch {
    throw new GameRequestError('unavailable')
  }
}
