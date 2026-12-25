import type {
  GameReviewOpeningResponse,
  JudgedMove as JudgedMoveRecord,
  LeftTheoryResponse,
  Line,
  Observation as ObservationRecord,
  OnlyMove as OnlyMoveRecord,
  PhaseStatistics as PhaseStatisticsRecord,
  Phases as PhasesRecord,
  PlayerColor,
  Ply as PlyRecord,
  PositionEvaluation as PositionEvaluationRecord,
  Positional as PositionalRecord,
  GameReviewReviewResponse as ReviewResponse,
  RepertoireCheckResponse,
  RepertoireDepartureResponse,
  ReviewSide as ReviewSideResponse,
  SelectedResponse,
  Statistics as StatisticsRecord,
  Tactic as TacticRecord,
  TheoryDatabase,
  VersionResponse,
} from '../../shared/api/apiTypes'
import { parseGame, type CatalogGame } from './gameCatalog'
import { gameApiPath, isGameRef, type GameRef } from './gameRef'
import { errorCode } from '../../shared/api/responseErrorCode'

// The review's shapes are generated from the backend (spec 5.4). Its plies, phases, statistics, and
// judged moves are API records whose fixed values are plain strings in Java, so their unions are
// named here.
export type ReviewSide = ReviewSideResponse
export type Phase = 'opening' | 'middlegame' | 'endgame'
export type Severity = 'none' | 'inaccuracy' | 'mistake' | 'blunder'

export type Ply = Omit<PlyRecord, 'color'> & { color: PlayerColor }

export type Phases = Omit<PhasesRecord, 'source'> & { source: 'supplied' | 'inferred' }

export type ReviewVersion = VersionResponse

export type PhaseStatistics = PhaseStatisticsRecord

export type Statistics = Omit<StatisticsRecord, 'byPhase'> & { byPhase: Record<Phase, PhaseStatistics> }

export type PositionEvaluation = PositionEvaluationRecord

export type EngineLine = Line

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

/**
 * A conservative tactic label proven by the server from the stored engine lines. `lineIndex` is the
 * index in the proving line of the move after which the pattern stands, or null when none.
 */
export type Tactic = Omit<TacticRecord, 'theme' | 'kind' | 'piece' | 'lineIndex'> & {
  theme: TacticTheme
  kind: 'allowed' | 'missed'
  piece: PieceName | null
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
 * played move's line. An observation, not the engine's reason. `squares` are passed pawns that only
 * the line with more of them has.
 */
export type Observation = Omit<ObservationRecord, 'feature' | 'side'> & {
  feature: ObservationFeature
  side: 'mover' | 'opponent'
}

/** Present only when no tactic explains a labelled move; empty observations mean nothing measured changed. */
export type Positional = Omit<PositionalRecord, 'observations'> & { observations: Observation[] }

/** The engine's move was the only good one: the next line scored `gap` units (20 per point) less. */
export type OnlyMove = OnlyMoveRecord

/** `positional` and `onlyMove` are null, or absent, when not computed. */
export type JudgedMove = Omit<
  JudgedMoveRecord, 'phase' | 'pass' | 'label' | 'mateEvent' | 'afterTerminal' | 'tactics' | 'positional' | 'onlyMove'
> & {
  phase: Phase
  pass: 'quick' | 'deep'
  label: Severity
  mateEvent: 'none' | 'missed_mate' | 'allowed_mate'
  afterTerminal: 'none' | 'checkmate' | 'stalemate'
  tactics: Tactic[]
  positional?: Positional | null
  onlyMove?: OnlyMove | null
}

export type SelectedSide = Omit<SelectedResponse, 'statistics' | 'moves'> & {
  statistics: Statistics
  moves: JudgedMove[]
}

/** A position the bundled Lichess opening table names; `ply` is its position index (0 is the start). */
export type NamedOpening = GameReviewOpeningResponse

export type GameReview = Omit<ReviewResponse, 'game' | 'plies' | 'phases' | 'selected'> & {
  game: CatalogGame
  plies: Ply[]
  phases: Phases | null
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
    const error = await errorCode(response)
    if (response.status === 401 || error === 'not_connected') throw new ReviewRequestError('not_connected')
    if (error === 'session_unavailable') throw new ReviewRequestError('session_unavailable')
    if (response.status === 404 || error === 'game_not_found') throw new ReviewRequestError('game_not_found')
    throw new ReviewRequestError('review_unavailable')
  }
  try {
    return review(await response.json() as ReviewResponse)
  } catch {
    throw new ReviewRequestError('review_unavailable')
  }
}

/** The review as the page reads it; its game card is checked, because the page links to the game. */
function review(value: ReviewResponse): GameReview {
  return { ...value, game: parseGame(value.game) } as GameReview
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

export type MainMove = LeftTheoryMove['mainMoves'][number]

type LeftTheoryMove = NonNullable<LeftTheoryResponse['move']>

/**
 * `byOwner` is true when the owner played the move that left theory, false for the opponent;
 * `playedGames` is null when the move is not among the moves Lichess listed (only the most played).
 */
export type LeftTheory = TheorySource & { checkedPlies: number; stale: boolean }
  & ({ status: 'in_theory' } | { status: 'left_theory'; move: LeftTheoryMove })

/** Lichess games from the rating group `ratingGroup` starts at, or Masters games (null). */
export type TheorySource = { database: TheoryDatabase; ratingGroup: number | null }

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

/** Asks the server for the first move, by either side, that left theory (at most 30 explorer requests). */
export async function requestLeftTheory(game: GameRef): Promise<LeftTheory> {
  if (!isGameRef(game.source, game.id)) throw new LeftTheoryRequestError({ kind: 'unavailable' })
  const response = await fetch(`${gameApiPath(game)}/left-theory`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    const error = await errorCode(response)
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
    return leftTheory(await response.json() as LeftTheoryResponse)
  } catch {
    throw new LeftTheoryRequestError({ kind: 'unavailable' })
  }
}

/** The answer as the page reads it: the move is there exactly when the game left theory. */
function leftTheory(value: LeftTheoryResponse): LeftTheory {
  const { database, ratingGroup, checkedPlies, stale, move } = value
  const shared = { database, ratingGroup, checkedPlies, stale }
  if (value.status === 'left_theory' && move !== null) return { ...shared, status: 'left_theory', move }
  if (value.status === 'in_theory' && move === null) return { ...shared, status: 'in_theory' }
  throw new Error('Invalid left theory')
}

/** Where the game left the owner's repertoires; null when it never entered one of their colour. */
export type RepertoireDeparture = RepertoireDepartureResponse

/** Compares the game with the owner's own repertoires; it needs no network. */
export async function requestRepertoireCheck(game: GameRef, signal: AbortSignal): Promise<RepertoireDeparture | null> {
  if (!isGameRef(game.source, game.id)) throw new ReviewRequestError('game_not_found')
  const response = await fetch(`${gameApiPath(game)}/repertoire-check`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!response.ok) throw new ReviewRequestError(response.status === 401 ? 'not_connected' : 'review_unavailable')
  return (await response.json() as RepertoireCheckResponse).departure
}
