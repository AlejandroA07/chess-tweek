// Guided Game's rules about positions and moves, without screens. Moved from GuidedGame.tsx.
import type { BarEvaluation } from '../../shared/chess/EvaluationBar'
import type { CatalogGame } from '../games/gameCatalog'
import type { GameReview } from '../games/reviewData'
import type { GameMove, GuidedGame as Game } from './guidedGameApi'

/** The most moves a game can start after, as the server checks it. */
export const MAX_START_PLY = 200

/** Whose turn it is on the board, or over when the game has finished. */
export type Turn = 'owner' | 'opponent' | 'over'

/** What to do now, in one line. */
export function boardHint({
  game,
  turn,
  bothSides,
  busy,
  chosen,
  review,
  tooLate,
}: {
  game: Game | null
  turn: Turn
  /** The owner moves both sides: Autoreplay is off, or Lichess has no games left. */
  bothSides: boolean
  busy: string | null
  chosen: CatalogGame | null
  review: GameReview | null
  tooLate: boolean
}) {
  if (busy === 'starting') return 'Starting the game…'
  if (busy === 'move') return 'Stockfish is checking your move…'
  if (busy === 'verdict') return 'Stockfish is checking the move…'
  if (busy === 'reply' && !bothSides) return 'Your opponent is choosing a reply…'
  if (game === null && chosen !== null && review === null) return 'Loading your game…'
  if (tooLate) return `A game can start only within its first ${MAX_START_PLY / 2} moves for each side. Step back to start.`
  if (turn === 'over') return 'The game is over. Play moves to explore, take a move back, or go to the starting position.'
  if (turn === 'owner') return game === null ? 'Play your first move on the board to start.' : 'Your move: play it on the board.'
  if (bothSides) return 'Play the other side’s move on the board, or choose it from the list.'
  return game === null ? 'Your opponent moves first here.' : 'Your opponent is to move.'
}

/**
 * The owner's first error in the game's own-moves analysis: an inaccuracy, mistake, or blunder, or
 * a missed or allowed mate, as Guided Game's review counts errors. Null when there is none.
 */
export function firstMistake(review: GameReview) {
  if (review.selected === null || review.selected.side !== 'my_moves') return null
  return review.selected.moves
    .filter((move) => move.label !== 'none' || move.mateEvent !== 'none')
    .reduce<{ ply: number; label: string } | null>((first, move) => first === null || move.ply < first.ply
      ? { ply: move.ply, label: move.label !== 'none' ? move.label : move.mateEvent === 'missed_mate' ? 'missed mate' : 'allowed mate' }
      : first, null)
}

/** Stockfish's review of a move of the game, or null while it has none. */
export function keptReview(move: GameMove) {
  return move.attempts.find((attempt) => attempt.state === 'kept')?.review ?? null
}

/**
 * The evaluation bar's reading (owner request, 2026-12-10): Stockfish's evaluation after the
 * judged move, from the search that judged it: the owner's last one against an opponent, or the
 * last one of either side when the owner moves both. Null before the first move, and for a move
 * kept without a verdict or before scores were stored.
 */
export function evaluationAfter(move: GameMove): BarEvaluation | null {
  const review = keptReview(move)
  if (review === null) return null
  // A move that ended the game has no score: the bar shows the result.
  const ended = review.answerLine.length === 0
  if (!ended && review.whiteCpAfter === null && review.whiteMateAfter === null) return null
  return { whiteExpected: review.whiteExpectedAfter, whiteCp: review.whiteCpAfter, whiteMate: review.whiteMateAfter }
}

/**
 * The owner's last move among the first {@code shown} of the game, not one played before it began;
 * null before the first.
 */
export function lastOwnerMove(game: Game, shown = game.moves.length): GameMove | null {
  return game.moves.slice(0, shown).reverse().find((move) => move.byOwner && move.ply >= game.openingPlies) ?? null
}

/** The last move of either side among the first {@code shown}, not one played before the game began. */
export function lastMove(game: Game, shown: number): GameMove | null {
  return shown > game.openingPlies ? game.moves[shown - 1] : null
}

/**
 * The exact position before the move at {@code ply}, as the server keeps it: castling rights and
 * the en passant square matter when Lichess looks the position up.
 */
export function positionBefore(game: Game, ply: number) {
  return ply === 0 ? game.startFen : game.moves[ply - 1].fen
}

/** Lichess writes castling as the king taking its own rook (e1h1); the game keeps e1g1. */
export function normalCastling(uci: string) {
  const castling: Record<string, string> = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' }
  return castling[uci] ?? uci
}

/**
 * Whether another move can be played at the position after {@code at} moves, dropping the later
 * ones, for either side. In a saved game only once the owner has said its later moves may go, and
 * not before the game began.
 */
export function canPlayFrom(game: Game, at: number, savedMayChange: boolean) {
  return (!game.saved || savedMayChange) && at >= game.openingPlies && at < game.moves.length
}
