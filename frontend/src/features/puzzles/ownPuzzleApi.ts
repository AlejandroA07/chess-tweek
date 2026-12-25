import type {
  GamePuzzleResponse,
  GamePuzzlesResponse,
  GameRunResponse,
  GameRunResultResponse,
  GameRunStepResponse,
  GroupsResponse,
  HintResponse,
  OwnLabel as OwnLabelResponse,
  OwnPhase,
  OwnPuzzleTrainingAttemptResponse,
  OwnPuzzleTrainingCompletionResponse,
  OwnPuzzleTrainingOverviewResponse,
  PageResponse,
  PuzzleAttemptMoveResponse,
  PuzzleResponse,
  RepetitionResponse,
  RevealResponse,
  SessionAttemptResponse,
  SourceGameResponse,
  TacticResponse,
} from '../../shared/api/apiTypes'
import { TACTIC_TEXT } from '../games/tacticText'
import type { TacticTheme } from '../games/reviewData'
import { isGameRef, type GameRef, type GameSource } from '../games/gameRef'
import {
  ACTIVE_LISTS,
  isInteger,
  moveResult,
  PuzzleRequestError,
  read,
  send,
  type ActiveList,
  type ListCount,
  type MoveResult,
  type PracticeSession,
  type RevealResult,
  type TrainingList,
} from './puzzles'

/**
 * The client for `/api/training/own-puzzles`. The response shapes are generated from the backend's
 * records (spec 5.4); the client renames the source game's `gameId` to the `id` of a {@link GameRef},
 * which it checks, because the page links to that game.
 */

export type OwnLabel = OwnLabelResponse
export type GamePhase = OwnPhase
export type GroupKind = 'opening' | 'phase' | 'tactic'
/** Which source games New Own Puzzles come from; `all` is both sites and bot games. */
export type SiteFilter = 'all' | Exclude<GameSource, 'import'>
/** Which New Own Puzzle solving starts next. */
export type NewOrder = 'newest' | 'random'

export type OwnTactic = TacticResponse

/** The exact Game Review position an Own Puzzle was created from. */
export type SourceGame = GameRef & { ply: number }

export type OwnPuzzle = Omit<PuzzleResponse, 'sourceGame'> & { sourceGame: SourceGame }

export type OwnPage = { total: number; puzzles: OwnPuzzle[] }

export type OwnGroups = GroupsResponse

export type GroupCount = OwnGroups['openings'][number]

export type OwnOverview = OwnPuzzleTrainingOverviewResponse

/** {@code positionFen} has the owner to move; {@code previousMove} led into it, or is null. */
export type OwnAttempt = Omit<OwnPuzzleTrainingAttemptResponse, 'puzzle'> & { puzzle: OwnPuzzle }

export type OwnCompletion = Omit<OwnPuzzleTrainingCompletionResponse, 'sourceGame'> & { sourceGame: SourceGame }

export type OwnSessionAttempt = { attempt: OwnAttempt; position: number; total: number }

export const LABEL_TEXT: Record<OwnLabel, string> = {
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
}

export const PHASE_TEXT: Record<GamePhase, string> = {
  opening: 'Opening',
  middlegame: 'Middlegame',
  endgame: 'Endgame',
}

export const SITE_TEXT: Record<GameSource, string> = { lichess: 'Lichess', chesscom: 'chess.com', bot: 'Bot', import: 'Imported' }

export const PAGE_SIZE = 20

/** A tactic label in the Game Review's words; a theme the interface does not know yet is spelled out. */
export function ownTacticText(tactic: OwnTactic) {
  const known = (TACTIC_TEXT as Record<string, Record<OwnTactic['kind'], string> | undefined>)[tactic.theme]
  if (known !== undefined) return known[tactic.kind]
  const name = tactic.theme.replaceAll('_', ' ')
  return `${tactic.kind === 'missed' ? 'Missed' : 'Allowed'}: ${name}`
}

/** The name of one group key in a summary. */
export function groupText(kind: GroupKind, key: string) {
  if (kind === 'phase') return PHASE_TEXT[key as GamePhase] ?? key
  // Groups count a theme for both kinds, so they name the theme rather than one kind of it.
  if (kind === 'tactic') return (TACTIC_GROUP_TEXT as Record<string, string>)[key] ?? capitalize(key.replaceAll('_', ' '))
  return key
}

const TACTIC_GROUP_TEXT: Record<TacticTheme, string> = {
  allowed_mate: 'Allowed mate',
  missed_mate: 'Missed mate',
  back_rank: 'Back-rank mate',
  hanging_piece: 'Hanging piece',
  fork: 'Fork',
  discovered_check: 'Discovered check',
  discovered_attack: 'Discovered attack',
  pin: 'Pin',
  skewer: 'Skewer',
  removing_defender: 'Removing the defender',
  trapped_piece: 'Trapped piece',
  deflection: 'Deflection',
  in_between_move: 'In-between move',
  general_tactics: 'Other tactics',
}

function capitalize(value: string) {
  return value.length === 0 ? value : value[0].toUpperCase() + value.slice(1)
}

const base = '/api/training/own-puzzles'
const PHASES = Object.keys(PHASE_TEXT) as GamePhase[]
const LISTS: TrainingList[] = [...ACTIVE_LISTS, 'mastered']
export const SITES: SiteFilter[] = ['all', 'lichess', 'chesscom', 'bot']
const ORDERS: NewOrder[] = ['newest', 'random']
const GROUP_KINDS: GroupKind[] = ['opening', 'phase', 'tactic']

export function isSiteFilter(value: unknown): value is SiteFilter {
  return SITES.includes(value as SiteFilter)
}

export function isNewOrder(value: unknown): value is NewOrder {
  return ORDERS.includes(value as NewOrder)
}

/** A group key the server accepts for Mastered practice. */
export function isGroupKey(kind: GroupKind, key: string) {
  if (kind === 'phase') return PHASES.includes(key as GamePhase)
  if (kind === 'tactic') return /^[a-z_]{1,40}$/.test(key)
  return isOpeningFamily(key)
}

export async function loadOverview(signal?: AbortSignal): Promise<OwnOverview> {
  return read<OwnOverview>(base, signal)
}

export async function loadNew(
  site: SiteFilter,
  offset: number,
  signal?: AbortSignal,
): Promise<OwnPage> {
  if (!isSiteFilter(site)) throw new PuzzleRequestError('unavailable')
  return ownPage(await read<PageResponse>(`${base}/new?${pageQuery(offset)}&source=${site}`, signal))
}

export async function loadDiscarded(offset: number, signal?: AbortSignal): Promise<OwnPage> {
  return ownPage(await read<PageResponse>(`${base}/discarded?${pageQuery(offset)}`, signal))
}

export async function loadInList(list: TrainingList, offset: number, signal?: AbortSignal): Promise<OwnPage> {
  if (!LISTS.includes(list)) throw new PuzzleRequestError('unavailable')
  return ownPage(await read<PageResponse>(`${base}/lists/${list}?${pageQuery(offset)}`, signal))
}

export async function loadOwnListCounts(signal?: AbortSignal): Promise<ListCount[]> {
  return (await read<RepetitionResponse>(`${base}/repetition`, signal)).lists
}

export async function loadOwnMastered(signal?: AbortSignal): Promise<OwnGroups> {
  return read<OwnGroups>(`${base}/repetition/mastered`, signal)
}

export async function discardOwnPuzzle(id: number): Promise<void> {
  await send(`${base}/${recordId(id)}/discard`)
}

export async function restoreOwnPuzzle(id: number): Promise<void> {
  await send(`${base}/${recordId(id)}/restore`)
}

export async function startNextNew(site: SiteFilter, order: NewOrder): Promise<OwnAttempt> {
  if (!isSiteFilter(site) || !isNewOrder(order)) throw new PuzzleRequestError('unavailable')
  return ownAttempt(await json<OwnPuzzleTrainingAttemptResponse>(
    await send(`${base}/new/attempts?source=${site}&order=${order}`)))
}

export async function startOwnPuzzle(id: number): Promise<OwnAttempt> {
  return ownAttempt(await json<OwnPuzzleTrainingAttemptResponse>(await send(`${base}/${recordId(id)}/attempts`)))
}

export async function submitOwnMove(attemptId: number, move: string): Promise<MoveResult<OwnCompletion>> {
  const value = await json<PuzzleAttemptMoveResponse<OwnPuzzleTrainingCompletionResponse>>(
    await send(`${base}/attempts/${recordId(attemptId)}/moves`, { move }))
  return moveResult({ ...value, completion: value.completion === null ? null : ownCompletion(value.completion) })
}

export async function requestOwnHint(attemptId: number): Promise<string> {
  return (await json<HintResponse>(await send(`${base}/attempts/${recordId(attemptId)}/hint`))).fromSquare
}

export async function revealOwnPuzzle(attemptId: number): Promise<RevealResult<OwnCompletion>> {
  const value = await json<RevealResponse<OwnPuzzleTrainingCompletionResponse>>(
    await send(`${base}/attempts/${recordId(attemptId)}/reveal`))
  return { remainingMoves: value.remainingMoves, completion: ownCompletion(value.completion) }
}

export async function startOwnListSession(list: ActiveList): Promise<PracticeSession> {
  if (!ACTIVE_LISTS.includes(list)) throw new PuzzleRequestError('unavailable')
  return json<PracticeSession>(await send(`${base}/repetition/${list}/sessions`))
}

export async function startOwnMasteredSession(kind: GroupKind, key: string): Promise<PracticeSession> {
  if (!GROUP_KINDS.includes(kind) || !isGroupKey(kind, key)) throw new PuzzleRequestError('unavailable')
  return json<PracticeSession>(
    await send(`${base}/repetition/mastered/${kind}/${encodeURIComponent(key)}/sessions`))
}

export async function nextOwnSessionPuzzle(sessionId: number): Promise<OwnSessionAttempt> {
  if (!isInteger(sessionId, 1, Number.MAX_SAFE_INTEGER)) throw new PuzzleRequestError('unavailable')
  const value = await json<SessionAttemptResponse<OwnPuzzleTrainingAttemptResponse>>(
    await send(`${base}/sessions/${sessionId}/attempts`))
  return { attempt: ownAttempt(value.attempt), position: value.position, total: value.total }
}

/** Deletes every Own Puzzle with its attempts and lists; the games and their analyses stay. */
export async function deleteAllOwnPuzzles(): Promise<void> {
  await send(base, undefined, 'DELETE')
}

/** One puzzle of a game: the owner's move it was made from, and its Training List (null while New). */
export type GamePuzzle = GamePuzzleResponse
/** How a finished Test mode run went; it passes when no solution was shown. */
export type GameRunResult = GameRunResultResponse
export type GameRunStep =
  | { kind: 'puzzle'; attempt: OwnAttempt; position: number; total: number }
  | { kind: 'finished'; result: GameRunResult; total: number }

/** The game's puzzles in move order, made first when an earlier analysis has none yet. */
export async function prepareGamePuzzles(game: GameRef): Promise<GamePuzzle[]> {
  return (await json<GamePuzzlesResponse>(await send(`${gameTraining(game)}/puzzles`))).puzzles
}

/** Starts a Test mode run over the game's puzzles; it replaces the last one. */
export async function startGameRun(game: GameRef): Promise<number> {
  return (await json<GameRunResponse>(await send(`${gameTraining(game)}/runs`))).runId
}

/** Starts the run's next puzzle and its Solve Time, or gives the result once all are finished. */
export async function nextGameRunStep(runId: number): Promise<GameRunStep> {
  const step = await json<GameRunStepResponse>(await send(`/api/training/game-runs/${recordId(runId)}/next`))
  if (step.result !== null) return { kind: 'finished', result: step.result, total: step.total }
  if (step.attempt === null) throw new PuzzleRequestError('unavailable')
  return { kind: 'puzzle', attempt: ownAttempt(step.attempt), position: step.position, total: step.total }
}

function gameTraining(game: GameRef) {
  if (!isGameRef(game.source, game.id)) throw new PuzzleRequestError('unavailable')
  return `/api/training/games/${game.source}/${encodeURIComponent(game.id)}`
}

function pageQuery(offset: number) {
  if (!isInteger(offset, 0, 100_000_000)) throw new PuzzleRequestError('unavailable')
  return `offset=${offset}&limit=${PAGE_SIZE}`
}

/** A positive record ID (Own Puzzle or attempt) for a request path. */
function recordId(id: number) {
  if (!isInteger(id, 1, Number.MAX_SAFE_INTEGER)) throw new PuzzleRequestError('unavailable')
  return id
}

/** The body of a successful response, typed by the backend's record. */
async function json<T>(response: Response): Promise<T> {
  return await response.json() as T
}

function ownPage(value: PageResponse): OwnPage {
  return { total: value.total, puzzles: value.puzzles.map(ownPuzzle) }
}

function ownPuzzle(value: PuzzleResponse): OwnPuzzle {
  return { ...value, sourceGame: sourceGame(value.sourceGame) }
}

function ownAttempt(value: OwnPuzzleTrainingAttemptResponse): OwnAttempt {
  return { ...value, puzzle: ownPuzzle(value.puzzle) }
}

function ownCompletion(value: OwnPuzzleTrainingCompletionResponse): OwnCompletion {
  return { ...value, sourceGame: sourceGame(value.sourceGame) }
}

/** The page links to the source game, so its reference is checked before it becomes a path. */
function sourceGame(value: SourceGameResponse): SourceGame {
  if (!isGameRef(value.source, value.gameId)) throw new PuzzleRequestError('unavailable')
  return { source: value.source, id: value.gameId, ply: value.ply }
}

/** As the server validates opening group keys: trimmed, 1 to 160 characters, no controls. */
function isOpeningFamily(value: string) {
  return value.length > 0 && value.length <= 160 && value === value.trim() && !hasControlCharacter(value)
}

/** True when the text holds a control character (U+0000 to U+001F, or U+007F to U+009F). */
function hasControlCharacter(value: string) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true
  }
  return false
}
