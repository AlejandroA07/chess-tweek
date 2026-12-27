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
  manual,
  busy,
  chosen,
  review,
  tooLate,
}: {
  game: Game | null
  turn: Turn
  manual: boolean
  busy: string | null
  chosen: CatalogGame | null
  review: GameReview | null
  tooLate: boolean
}) {
  if (busy === 'starting') return 'Starting the game…'
  if (busy === 'move') return 'Stockfish is checking your move…'
  if (busy === 'reply' && !manual) return 'Your opponent is choosing a reply…'
  if (game === null && chosen !== null && review === null) return 'Loading your game…'
  if (tooLate) return `A game can start only within its first ${MAX_START_PLY / 2} moves for each side. Step back to start.`
  if (turn === 'over') return 'The game is over. Play moves to explore, take a move back, or go to the starting position.'
  if (turn === 'owner') return game === null ? 'Play your first move on the board to start.' : 'Your move: play it on the board.'
  if (manual) return 'Choose your opponent’s reply from the list, or play it on the board.'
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

/**
 * The evaluation bar's reading (owner request, 2026-12-10): Stockfish's evaluation after the
 * owner's last move, from the search that judged it, kept until their next move. It never reads
 * the position the owner is about to move in, so it gives nothing away. Null before the first
 * move, and for a move kept before scores were stored.
 */
export function evaluationAfter(move: GameMove): BarEvaluation | null {
  const review = move.attempts.find((attempt) => attempt.state === 'kept')?.review ?? null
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
 * ones. In a saved game only once the owner has said its later moves may go; not before the game
 * began; and an opponent's move only where the owner moved before it, as only the owner's moves
 * are taken back.
 */
export function canPlayFrom(game: Game, at: number, savedMayChange: boolean) {
  if ((game.saved && !savedMayChange) || at < game.openingPlies || at >= game.moves.length) return false
  return game.moves[at].byOwner || (at > game.openingPlies && game.moves[at - 1].byOwner)
}
