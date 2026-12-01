import { parseGame, type CatalogGame } from './gameCatalog'
import { gameApiPath, isGameRef, type GameRef } from './gameRef'

export type ReviewSide = 'my_moves' | 'opponent_moves'
export type Phase = 'opening' | 'middlegame' | 'endgame'
export type Severity = 'none' | 'inaccuracy' | 'mistake' | 'blunder'

export type Ply = { ply: number; color: 'white' | 'black'; san: string; uci: string; fen: string }

export type Phases = { source: 'supplied' | 'inferred'; middlegameStart: number; endgameStart: number | null }

export type ReviewVersion = { id: number; completedAt: string; currentProfile: boolean }

export type PhaseStatistics = {
  moves: number
  inaccuracies: number
  mistakes: number
  blunders: number
  averageLoss: number
  averageCentipawnLoss: number
}

export type Statistics = PhaseStatistics & { byPhase: Record<Phase, PhaseStatistics> }

export type PositionEvaluation = {
  index: number
  whiteExpected: number
  whiteCp: number | null
  whiteMate: number | null
}

export type EngineLine = {
  move: string
  moveSan: string
  cp: number | null
  mate: number | null
  win: number
  draw: number
  loss: number
  pv: string[]
  pvSan: string[]
}

export type TacticTheme =
  | 'allowed_mate'
  | 'missed_mate'
  | 'back_rank'
  | 'hanging_piece'
  | 'fork'
  | 'discovered_check'
  | 'discovered_attack'
  | 'pin'
  | 'skewer'
  | 'removing_defender'
  | 'trapped_piece'
  | 'deflection'
  | 'in_between_move'
  | 'general_tactics'

export const TACTIC_THEMES: TacticTheme[] = [
  'allowed_mate', 'missed_mate', 'back_rank', 'hanging_piece', 'fork', 'discovered_check', 'discovered_attack',
  'pin', 'skewer', 'removing_defender', 'trapped_piece', 'deflection', 'in_between_move', 'general_tactics',
]

export type PieceName = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king'

/** A conservative tactic label proven by the server from the stored engine lines. */
export type Tactic = {
  theme: TacticTheme
  kind: 'allowed' | 'missed'
  piece: PieceName | null
  square: string | null
  targets: string[]
  /** Index in the proving line of the move after which the pattern stands; absent or null when none. */
  lineIndex?: number | null
}

export type ObservationFeature =
  | 'material'
  | 'bishop_pair'
  | 'king_shelter'
  | 'open_files_near_king'
  | 'castling'
  | 'passed_pawns'
  | 'isolated_pawns'
  | 'doubled_pawns'
  | 'development'
  | 'mobility'

export const OBSERVATION_FEATURES: ObservationFeature[] = [
  'material', 'bishop_pair', 'king_shelter', 'open_files_near_king', 'castling', 'passed_pawns', 'isolated_pawns',
  'doubled_pawns', 'development', 'mobility',
]

/**
 * One measured feature that differs between the end of the engine's line and the end of the
 * played move's line. An observation, not the engine's reason.
 */
export type Observation = {
  feature: ObservationFeature
  side: 'mover' | 'opponent'
  best: number
  played: number
  /** Passed pawns that only the line with more of them has. */
  squares: string[]
}

/** Present only when no tactic explains a labelled move; empty observations mean nothing measured changed. */
export type Positional = { plies: number; observations: Observation[] }

/** The engine's move was the only good one: the next line scored `gap` units (20 per point) less. */
export type OnlyMove = { nextBestMove: string; nextBestSan: string; gap: number }

export type JudgedMove = {
  ply: number
  san: string
  uci: string
  fenBefore: string
  phase: Phase
  pass: 'quick' | 'deep'
  label: Severity
  mateEvent: 'none' | 'missed_mate' | 'allowed_mate'
  playedBest: boolean
  bestMove: string
  bestMoveSan: string | null
  expectedBefore: number
  expectedAfter: number
  loss: number
  afterTerminal: 'none' | 'checkmate' | 'stalemate'
  before: EngineLine[]
  after: EngineLine[]
  tactics: Tactic[]
  /** Absent or null when not computed. */
  positional?: Positional | null
  onlyMove?: OnlyMove | null
}

export type SelectedSide = {
  side: ReviewSide
  versionId: number
  analyzedColor: 'white' | 'black'
  engineName: string
  quickNodes: number
  deepNodes: number
  completedAt: string
  currentProfile: boolean
  statistics: Statistics
  evaluations: PositionEvaluation[]
  moves: JudgedMove[]
}

/** A position the bundled Lichess opening table names; `ply` is its position index (0 is the start). */
export type NamedOpening = { ply: number; eco: string; name: string }

export type GameReview = {
  game: CatalogGame
  initialFen: string
  plies: Ply[]
  openings: NamedOpening[]
  phases: Phases | null
  myMoves: ReviewVersion | null
  opponentMoves: ReviewVersion | null
  selected: SelectedSide | null
}

export type ReviewFailure =
  | 'not_connected'
  | 'session_unavailable'
  | 'game_not_found'
  | 'review_unavailable'

export class ReviewRequestError extends Error {
  constructor(readonly failure: ReviewFailure) {
    super(failure)
  }
}

const MAX_PLIES = 1_200
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/
const ECO = /^[A-E][0-9]{2}$/
const PHASES: readonly Phase[] = ['opening', 'middlegame', 'endgame']

export async function requestReview(
  game: GameRef,
  side: ReviewSide | null,
  signal: AbortSignal,
): Promise<GameReview> {
  if (!isGameRef(game.source, game.id)) throw new ReviewRequestError('game_not_found')
  const query = side === null ? '' : `?side=${side}`
  const response = await fetch(`${gameApiPath(game)}/review${query}`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!response.ok) {
    const error = await safeErrorCode(response)
    if (response.status === 401 || error === 'not_connected') throw new ReviewRequestError('not_connected')
    if (error === 'session_unavailable') throw new ReviewRequestError('session_unavailable')
    if (response.status === 404 || error === 'game_not_found') throw new ReviewRequestError('game_not_found')
    throw new ReviewRequestError('review_unavailable')
  }
  try {
    return parseReview(await response.json() as unknown)
  } catch {
    throw new ReviewRequestError('review_unavailable')
  }
}

async function safeErrorCode(response: Response) {
  try {
    const body: unknown = await response.json()
    return isRecord(body) && isText(body.error, 64) ? body.error : null
  } catch {
    return null
  }
}

/** Validates the whole response; any unexpected shape is rejected rather than partially shown. */
export function parseReview(value: unknown): GameReview {
  if (
    !isRecord(value) ||
    !isFen(value.initialFen) ||
    !Array.isArray(value.plies) ||
    !Array.isArray(value.openings)
  ) {
    throw new Error('Invalid review')
  }
  const game = parseGame(value.game)
  if (value.plies.length > MAX_PLIES) throw new Error('Invalid review')
  const plies = value.plies.map((ply, index) => parsePly(ply, index))
  const openings = parseOpenings(value.openings, plies.length)
  const phases = value.phases === null ? null : parsePhases(value.phases)
  const selected = value.selected === null ? null : parseSelected(value.selected, plies.length)
  const myMoves = parseVersion(value.myMoves)
  const opponentMoves = parseVersion(value.opponentMoves)
  if (
    selected !== null &&
    (selected.side === 'my_moves' ? myMoves : opponentMoves)?.id !== selected.versionId
  ) {
    throw new Error('Invalid review')
  }
  return { game, initialFen: value.initialFen, plies, openings, phases, myMoves, opponentMoves, selected }
}

/** Named positions in strictly increasing position order, each within the game. */
function parseOpenings(value: unknown[], plyCount: number): NamedOpening[] {
  let previous = -1
  return value.map((opening) => {
    if (
      !isRecord(opening) ||
      !isInteger(opening.ply, previous + 1, plyCount) ||
      typeof opening.eco !== 'string' ||
      !ECO.test(opening.eco) ||
      !isText(opening.name, 160)
    ) {
      throw new Error('Invalid review')
    }
    previous = opening.ply
    return { ply: opening.ply, eco: opening.eco, name: opening.name }
  })
}

/** The opening named at position `index` or most recently before it, or null before any name. */
export function openingAt(openings: readonly NamedOpening[], index: number): NamedOpening | null {
  let current: NamedOpening | null = null
  for (const opening of openings) {
    if (opening.ply > index) break
    current = opening
  }
  return current
}

export type MainMove = { uci: string; san: string; games: number }

export type LeftTheory =
  | { status: 'in_theory'; checkedPlies: number; stale: boolean }
  | {
      status: 'left_theory'
      checkedPlies: number
      stale: boolean
      move: {
        ply: number
        color: 'white' | 'black'
        /** True when the owner played the move that left theory, false for the opponent. */
        byOwner: boolean
        san: string
        uci: string
        fenBefore: string
        /** Null when the move is not among the moves Lichess listed (only the most played). */
        playedGames: number | null
        positionGames: number
        mainMoves: MainMove[]
      }
    }

export type LeftTheoryFailure =
  | { kind: 'not_connected' }
  | { kind: 'session_unavailable' }
  | { kind: 'rate_limited'; retryAfterSeconds: number }
  | { kind: 'lichess_unavailable' }
  | { kind: 'unavailable' }

export class LeftTheoryRequestError extends Error {
  constructor(readonly failure: LeftTheoryFailure) {
    super(failure.kind)
  }
}

/** Asks the server for the first move, by either side, that left Masters theory (at most 30 Masters requests). */
export async function requestLeftTheory(game: GameRef, plyCount: number): Promise<LeftTheory> {
  if (!isGameRef(game.source, game.id)) throw new LeftTheoryRequestError({ kind: 'unavailable' })
  const response = await fetch(`${gameApiPath(game)}/left-theory`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    const error = await safeErrorCode(response)
    if (response.status === 401 || error === 'not_connected') throw new LeftTheoryRequestError({ kind: 'not_connected' })
    if (error === 'session_unavailable') throw new LeftTheoryRequestError({ kind: 'session_unavailable' })
    if (response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After'))
      throw new LeftTheoryRequestError({
        kind: 'rate_limited',
        retryAfterSeconds: Number.isInteger(seconds) && seconds > 0 && seconds <= 86_400 ? seconds : 60,
      })
    }
    if (error === 'lichess_unavailable' || error === 'invalid_lichess_response' || error === 'lichess_explorer_refused') {
      throw new LeftTheoryRequestError({ kind: 'lichess_unavailable' })
    }
    throw new LeftTheoryRequestError({ kind: 'unavailable' })
  }
  try {
    return parseLeftTheory(await response.json() as unknown, plyCount)
  } catch {
    throw new LeftTheoryRequestError({ kind: 'unavailable' })
  }
}

export function parseLeftTheory(value: unknown, plyCount: number): LeftTheory {
  if (!isRecord(value) || !isInteger(value.checkedPlies, 0, 30) || typeof value.stale !== 'boolean') {
    throw new Error('Invalid left theory')
  }
  if (value.status === 'in_theory' && value.move === null) {
    return { status: 'in_theory', checkedPlies: value.checkedPlies, stale: value.stale }
  }
  const move = value.move
  if (
    value.status !== 'left_theory' ||
    !isRecord(move) ||
    !isInteger(move.ply, 1, plyCount) ||
    !isInteger(move.ply, 1, value.checkedPlies) ||
    move.color !== (move.ply % 2 === 1 ? 'white' : 'black') ||
    typeof move.byOwner !== 'boolean' ||
    !isText(move.san, 10) ||
    !isUci(move.uci) ||
    !isFen(move.fenBefore) ||
    !(move.playedGames === null || isInteger(move.playedGames, 0, Number.MAX_SAFE_INTEGER)) ||
    !isInteger(move.positionGames, 0, Number.MAX_SAFE_INTEGER) ||
    !Array.isArray(move.mainMoves) ||
    move.mainMoves.length > 3
  ) {
    throw new Error('Invalid left theory')
  }
  const mainMoves = move.mainMoves.map((main: unknown) => {
    if (!isRecord(main) || !isUci(main.uci) || !isText(main.san, 10) || !isInteger(main.games, 1, Number.MAX_SAFE_INTEGER)) {
      throw new Error('Invalid left theory')
    }
    return { uci: main.uci, san: main.san, games: main.games }
  })
  return {
    status: 'left_theory',
    checkedPlies: value.checkedPlies,
    stale: value.stale,
    move: {
      ply: move.ply,
      color: move.color as 'white' | 'black',
      byOwner: move.byOwner,
      san: move.san,
      uci: move.uci,
      fenBefore: move.fenBefore,
      playedGames: move.playedGames as number | null,
      positionGames: move.positionGames,
      mainMoves,
    },
  }
}

function parsePly(value: unknown, index: number): Ply {
  if (
    !isRecord(value) ||
    value.ply !== index + 1 ||
    !isOneOf(value.color, ['white', 'black']) ||
    !isText(value.san, 10) ||
    !isUci(value.uci) ||
    !isFen(value.fen)
  ) {
    throw new Error('Invalid ply')
  }
  return value as Ply
}

function parsePhases(value: unknown): Phases {
  if (
    !isRecord(value) ||
    !isOneOf(value.source, ['supplied', 'inferred']) ||
    // A short game can end before the inferred middlegame or endgame starts.
    !isInteger(value.middlegameStart, 0, MAX_PLIES) ||
    !(value.endgameStart === null || isInteger(value.endgameStart, value.middlegameStart, MAX_PLIES))
  ) {
    throw new Error('Invalid phases')
  }
  return value as Phases
}

function parseVersion(value: unknown): ReviewVersion | null {
  if (value === null) return null
  if (
    !isRecord(value) ||
    !isInteger(value.id, 1, Number.MAX_SAFE_INTEGER) ||
    !isDate(value.completedAt) ||
    typeof value.currentProfile !== 'boolean'
  ) {
    throw new Error('Invalid version')
  }
  return value as ReviewVersion
}

function parseSelected(value: unknown, plyCount: number): SelectedSide {
  if (
    !isRecord(value) ||
    !isOneOf(value.side, ['my_moves', 'opponent_moves']) ||
    !isInteger(value.versionId, 1, Number.MAX_SAFE_INTEGER) ||
    !isOneOf(value.analyzedColor, ['white', 'black']) ||
    !isText(value.engineName, 64) ||
    !isInteger(value.quickNodes, 1, Number.MAX_SAFE_INTEGER) ||
    !isInteger(value.deepNodes, 1, Number.MAX_SAFE_INTEGER) ||
    !isDate(value.completedAt) ||
    typeof value.currentProfile !== 'boolean' ||
    !Array.isArray(value.evaluations) ||
    value.evaluations.length > plyCount + 1 ||
    !Array.isArray(value.moves) ||
    value.moves.length > plyCount
  ) {
    throw new Error('Invalid selected side')
  }
  const statistics = parseStatistics(value.statistics)
  const evaluations = value.evaluations.map((evaluation) => parseEvaluation(evaluation, plyCount))
  const moves = value.moves.map((move) => parseJudgedMove(move, plyCount))
  return { ...(value as SelectedSide), statistics, evaluations, moves }
}

function parseStatistics(value: unknown): Statistics {
  if (!isRecord(value) || !isPhaseStatistics(value)) throw new Error('Invalid statistics')
  const byPhase = (value as Record<string, unknown>).byPhase
  if (!isRecord(byPhase) || !PHASES.every((phase) => isPhaseStatistics(byPhase[phase]))) {
    throw new Error('Invalid statistics')
  }
  return value as Statistics
}

function isPhaseStatistics(value: unknown): value is PhaseStatistics {
  return (
    isRecord(value) &&
    isInteger(value.moves, 0, MAX_PLIES) &&
    isInteger(value.inaccuracies, 0, value.moves) &&
    isInteger(value.mistakes, 0, value.moves) &&
    isInteger(value.blunders, 0, value.moves) &&
    isNumber(value.averageLoss, 0, 100) &&
    isNumber(value.averageCentipawnLoss, 0, 1_000)
  )
}

function parseEvaluation(value: unknown, plyCount: number): PositionEvaluation {
  if (
    !isRecord(value) ||
    !isInteger(value.index, 0, plyCount) ||
    !isInteger(value.whiteExpected, 0, 2_000) ||
    !(value.whiteCp === null || isInteger(value.whiteCp, -100_000, 100_000)) ||
    !(value.whiteMate === null || isInteger(value.whiteMate, -1_000, 1_000))
  ) {
    throw new Error('Invalid evaluation')
  }
  return value as PositionEvaluation
}

/** Parses one judged move of at most {@code plyCount} plies into the game; throws when it is invalid. */
export function parseJudgedMove(value: unknown, plyCount: number): JudgedMove {
  if (
    !isRecord(value) ||
    !isInteger(value.ply, 1, plyCount) ||
    !isText(value.san, 10) ||
    !isUci(value.uci) ||
    !isFen(value.fenBefore) ||
    !isOneOf(value.phase, PHASES) ||
    !isOneOf(value.pass, ['quick', 'deep']) ||
    !isOneOf(value.label, ['none', 'inaccuracy', 'mistake', 'blunder']) ||
    !isOneOf(value.mateEvent, ['none', 'missed_mate', 'allowed_mate']) ||
    typeof value.playedBest !== 'boolean' ||
    !isUci(value.bestMove) ||
    !(value.bestMoveSan === null || isText(value.bestMoveSan, 10)) ||
    !isInteger(value.expectedBefore, 0, 2_000) ||
    !isInteger(value.expectedAfter, 0, 2_000) ||
    !isInteger(value.loss, 0, 2_000) ||
    !isOneOf(value.afterTerminal, ['none', 'checkmate', 'stalemate']) ||
    !Array.isArray(value.before) ||
    value.before.length > 3 ||
    !Array.isArray(value.after) ||
    value.after.length > 3 ||
    !Array.isArray(value.tactics) ||
    value.tactics.length > 6
  ) {
    throw new Error('Invalid judged move')
  }
  return {
    ...(value as JudgedMove),
    before: value.before.map(parseLine),
    after: value.after.map(parseLine),
    tactics: value.tactics.map(parseTactic),
    positional: value.positional === undefined || value.positional === null ? null : parsePositional(value.positional),
    onlyMove: value.onlyMove === undefined || value.onlyMove === null ? null : parseOnlyMove(value.onlyMove),
  }
}

function parsePositional(value: unknown): Positional {
  if (
    !isRecord(value) ||
    !isInteger(value.plies, 1, 40) ||
    !Array.isArray(value.observations) ||
    value.observations.length > 24
  ) {
    throw new Error('Invalid positional observations')
  }
  return { plies: value.plies, observations: value.observations.map(parseObservation) }
}

function parseObservation(value: unknown): Observation {
  if (
    !isRecord(value) ||
    !isOneOf(value.feature, OBSERVATION_FEATURES) ||
    !isOneOf(value.side, ['mover', 'opponent']) ||
    !isInteger(value.best, -1_000, 1_000) ||
    !isInteger(value.played, -1_000, 1_000) ||
    !Array.isArray(value.squares) ||
    value.squares.length > 8 ||
    !value.squares.every((square) => typeof square === 'string' && SQUARE.test(square))
  ) {
    throw new Error('Invalid observation')
  }
  return value as Observation
}

function parseOnlyMove(value: unknown): OnlyMove {
  if (
    !isRecord(value) ||
    !isUci(value.nextBestMove) ||
    !isText(value.nextBestSan, 10) ||
    !isInteger(value.gap, 1, 2_000)
  ) {
    throw new Error('Invalid only move')
  }
  return value as OnlyMove
}

const SQUARE = /^[a-h][1-8]$/

function parseTactic(value: unknown): Tactic {
  if (
    !isRecord(value) ||
    !isOneOf(value.theme, TACTIC_THEMES) ||
    !isOneOf(value.kind, ['allowed', 'missed']) ||
    !(value.piece === null || isOneOf(value.piece, ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'])) ||
    !(value.square === null || (typeof value.square === 'string' && SQUARE.test(value.square))) ||
    !Array.isArray(value.targets) ||
    value.targets.length > 8 ||
    !value.targets.every((target) => typeof target === 'string' && SQUARE.test(target)) ||
    !(value.lineIndex === undefined || value.lineIndex === null
      || (Number.isInteger(value.lineIndex) && (value.lineIndex as number) >= 0 && (value.lineIndex as number) < 40))
  ) {
    throw new Error('Invalid tactic')
  }
  return value as Tactic
}

function parseLine(value: unknown): EngineLine {
  if (
    !isRecord(value) ||
    !isUci(value.move) ||
    !isText(value.moveSan, 10) ||
    !(value.cp === null || isInteger(value.cp, -100_000, 100_000)) ||
    !(value.mate === null || isInteger(value.mate, -1_000, 1_000)) ||
    (value.cp === null) === (value.mate === null) ||
    !isInteger(value.win, 0, 1_000) ||
    !isInteger(value.draw, 0, 1_000) ||
    !isInteger(value.loss, 0, 1_000) ||
    !Array.isArray(value.pv) ||
    value.pv.length > 64 ||
    !value.pv.every(isUci) ||
    !Array.isArray(value.pvSan) ||
    value.pvSan.length > value.pv.length ||
    !value.pvSan.every((san) => isText(san, 10))
  ) {
    throw new Error('Invalid engine line')
  }
  return value as EngineLine
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max
}

function isFen(value: unknown): value is string {
  return isText(value, 100) && /^[1-8pnbrqkPNBRQK/]+ [wb] /.test(value)
}

function isUci(value: unknown): value is string {
  return typeof value === 'string' && UCI.test(value)
}

function isInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

function isNumber(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function isDate(value: unknown): value is string {
  return isText(value, 40) && Number.isFinite(Date.parse(value))
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && allowed.includes(value as T)
}
