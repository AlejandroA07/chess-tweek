import type {
  BotGameHintResponse,
  BotGameHomeResponse,
  BotGameOpeningResponse,
  BotGameResponse,
  BotNamedOpeningResponse,
  BotOpeningSearchResponse,
  BotRatingResponse,
  BotRepertoireResponse,
} from '../../shared/api/apiTypes'
import { errorCode } from '../../shared/api/responseErrorCode'
import { SERVER_ERROR } from '../../shared/api/trainingErrorCodes'
import { TrainingRequestError } from '../../shared/api/trainingRequestError'

// Play against Stockfish, a game against the bot (docs/specs/bot-games.md). The shapes are generated from the backend.
export type BotGame = BotGameResponse
export type BotHome = BotGameHomeResponse
export type BotRating = BotRatingResponse
export type BotRepertoire = BotRepertoireResponse
export type NamedOpening = BotNamedOpeningResponse
/** Exactly one of a repertoire and a name of the opening list. */
export type ChosenOpening = BotGameOpeningResponse
/**
 * `side` is the owner's side while no opening is chosen; an opening decides it. The minutes are kept
 * while the timer is off, for when it is turned on again; a casual game has none.
 */
export type GameSettings = {
  casual: boolean
  rating: number
  minutes: number
  timed: boolean
  side: BotGame['ownerSide']
  openings: ChosenOpening[]
}

/** Whether the owner has moved: until then the game counts nowhere, and leaving the page drops it. */
export function ownerHasMoved({ ownerSide, ply }: Pick<BotGame, 'ownerSide' | 'ply'>) {
  return ply > (ownerSide === 'white' ? 0 : 1)
}

export class PlayRequestError extends TrainingRequestError<
  | 'not_connected'
  | 'session_unavailable'
  | 'unavailable'
  | 'stale'
  | 'in_progress'
  | 'losing'
  | 'draw_refused'
  | 'not_found'
  | 'illegal_move'
  | 'repertoire_not_found'
  | 'engine_busy'
  | 'engine_unavailable'
  | 'engine_failed'
  | 'engine_profile_missing'
  | 'engine_profile_outdated'
> {}

const base = '/api/training/bot-games'

export async function loadBotGames(signal?: AbortSignal): Promise<BotHome> {
  return await (await read(base, signal)).json() as BotHome
}

/** The search text's bounds, as the server checks them. */
export const MIN_SEARCH = 2
export const MAX_SEARCH = 80

export async function searchOpenings(text: string, signal?: AbortSignal): Promise<NamedOpening[]> {
  const response = await read(`${base}/openings?query=${encodeURIComponent(text)}`, signal)
  return (await response.json() as BotOpeningSearchResponse).openings
}

/** Starts a game, in place of one the owner has not moved in yet. */
export async function startBotGame({ casual, rating, minutes, timed, side, openings }: GameSettings): Promise<BotGame> {
  return game(await post(base, {
    rating,
    minutes,
    timed: timed && !casual,
    side,
    openings: openings.map((opening) =>
      opening.name === null ? { repertoireId: opening.repertoireId } : { name: opening.name }),
    casual,
  }))
}

export async function playMove(current: BotGame, move: string): Promise<BotGame> {
  return game(await post(`${base}/${current.id}/moves/${current.ply}`, { move }))
}

export async function requestBotMove(current: BotGame): Promise<BotGame> {
  return game(await post(`${base}/${current.id}/replies/${current.ply}`))
}

/** Asks the server whether the owner's time has run out: its clock decides. */
export async function checkClock(id: number): Promise<BotGame> {
  return game(await post(`${base}/${id}/clock`))
}

/** Resigns; null when the game was taken away because the owner had not moved yet. */
export async function resign(id: number): Promise<BotGame | null> {
  const response = await post(`${base}/${id}/resign`)
  return response.status === 204 ? null : game(response)
}

/** Offers a draw; the server refuses with `draw_refused` where Stockfish stands better. */
export async function offerDraw(id: number): Promise<BotGame> {
  return game(await post(`${base}/${id}/draw`))
}

/** Takes back the owner's last move and Stockfish's answer to it, in a casual game on the owner's move. */
export async function takeBack(current: BotGame): Promise<BotGame> {
  return game(await post(`${base}/${current.id}/take-backs/${current.ply}`))
}

/** Stockfish's best move for the owner, in a casual game on their move. */
export async function requestHint(current: BotGame): Promise<string> {
  return (await (await post(`${base}/${current.id}/hints/${current.ply}`)).json() as BotGameHintResponse).move
}

/**
 * Takes the game away; null once it is gone. From a losing position the server refuses with
 * `losing` until `endStreak` agrees that the winning streak ends.
 */
export async function abort(id: number, endStreak: boolean): Promise<BotGame | null> {
  const response = await post(`${base}/${id}/abort`, { endStreak })
  return response.status === 204 ? null : game(response)
}

async function game(response: Response): Promise<BotGame> {
  return await response.json() as BotGame
}

async function read(url: string, signal?: AbortSignal) {
  return checked(await fetch(url, { credentials: 'same-origin', signal }))
}

async function post(url: string, body?: unknown) {
  return checked(await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }))
}

const ERRORS: Record<string, PlayRequestError['code']> = {
  [SERVER_ERROR.botGameStale]: 'stale',
  [SERVER_ERROR.botGameInProgress]: 'in_progress',
  [SERVER_ERROR.botGameNotFound]: 'not_found',
  [SERVER_ERROR.botGameLosing]: 'losing',
  [SERVER_ERROR.botGameDrawRefused]: 'draw_refused',
  [SERVER_ERROR.illegalMove]: 'illegal_move',
  [SERVER_ERROR.repertoireNotFound]: 'repertoire_not_found',
  [SERVER_ERROR.engineBusy]: 'engine_busy',
  [SERVER_ERROR.engineUnavailable]: 'engine_unavailable',
  [SERVER_ERROR.engineFailed]: 'engine_failed',
  [SERVER_ERROR.engineProfileMissing]: 'engine_profile_missing',
  [SERVER_ERROR.engineProfileOutdated]: 'engine_profile_outdated',
}

async function checked(response: Response) {
  if (response.ok) return response
  if (response.status === 401) throw new PlayRequestError('not_connected')
  const code = await errorCode(response)
  const known = code === null ? undefined : ERRORS[code]
  if (known !== undefined) throw new PlayRequestError(known)
  throw new PlayRequestError(response.status === 503 && code === SERVER_ERROR.sessionUnavailable
    ? 'session_unavailable' : 'unavailable')
}

/** What went wrong, in a sentence. */
export function playFailureText(failure: unknown, fallback: string) {
  switch (failure instanceof PlayRequestError ? failure.code : null) {
    case 'illegal_move':
      return 'That move is not legal in this position. Choose another move.'
    case 'repertoire_not_found':
      return 'A chosen repertoire no longer exists. Take it off the list.'
    case 'draw_refused':
      return 'Stockfish stands better and plays on.'
    case 'in_progress':
      return 'A game is still being played, perhaps in another tab.'
    case 'engine_busy':
      return 'Stockfish is busy with another task, such as a game analysis. It moves when that is done; no clock is running.'
    case 'engine_unavailable':
      return 'Stockfish could not be started. Check it in Settings; no clock is running.'
    case 'engine_profile_missing':
      return 'Stockfish has not been benchmarked yet. Run the benchmark in Settings first.'
    case 'engine_profile_outdated':
      return 'The installed Stockfish changed since its benchmark. Run the benchmark again in Settings.'
    case 'engine_failed':
      return 'Stockfish did not give a usable move. No clock is running; ask it again.'
    default:
      return `${fallback} Try again.`
  }
}

/** What went wrong when Stockfish was asked about the owner's position, where the owner's clock may be running. */
export function askFailureText(failure: unknown, fallback: string) {
  switch (failure instanceof PlayRequestError ? failure.code : null) {
    case 'engine_busy':
      return `${fallback} Stockfish is busy with another task, such as a game analysis. Try again when that is done.`
    case 'engine_unavailable':
      return `${fallback} Stockfish could not be started. Check it in Settings.`
    case 'engine_failed':
      return `${fallback} Try again.`
    default:
      return playFailureText(failure, fallback)
  }
}
