// The Game Review's words: labels, move names, scores, and dates. Moved from GameReview.tsx.
import { formatEngineScore } from '../../shared/chess/EvaluationBar'
import type { GameSource } from './gameRef'
import { type EngineLine, type JudgedMove, type Phase, type ReviewSide, type Severity } from './reviewData'

export const SEVERITY_TEXT: Record<Exclude<Severity, 'none'>, string> = {
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
}
export const SEVERITY_SYMBOL: Record<Exclude<Severity, 'none'>, string> = {
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
}
export const PHASE_TEXT: Record<Phase, string> = {
  opening: 'Opening',
  middlegame: 'Middlegame',
  endgame: 'Endgame',
}
const SIDE_TEXT: Record<ReviewSide, string> = {
  my_moves: 'My Moves',
  opponent_moves: 'Opponent Moves',
}

/**
 * How a review names a side: the owner's and the opponent's, or its color in an imported game,
 * where neither side is the owner's (docs/specs/imported-page.md, decision 7). Such a game stores
 * White on the owner's side.
 */
export function sideText(game: { source: GameSource }, side: ReviewSide) {
  if (game.source !== 'import') return SIDE_TEXT[side]
  return side === 'my_moves' ? 'White' : 'Black'
}

/** The player of a move, for the start of a sentence: You, Your opponent, or an imported game's color. */
export function moverText(game: { source: GameSource; ownerColor: 'white' | 'black' }, ply: number) {
  const color = ply % 2 === 1 ? 'white' : 'black'
  if (game.source === 'import') return titleCase(color)
  return color === game.ownerColor ? 'You' : 'Your opponent'
}

/** Whose move it is, inside a sentence: your, your opponent’s, or an imported game's color. */
export function moverPossessive(game: { source: GameSource; ownerColor: 'white' | 'black' }, ply: number) {
  const mover = moverText(game, ply)
  return mover === 'You' ? 'your' : mover === 'Your opponent' ? 'your opponent’s' : `${mover}’s`
}

/** "12. Nf3" for White's move, "12… Nf6" for Black's. */
export function moveLabel(ply: number, san: string) {
  const number = Math.ceil(ply / 2)
  return ply % 2 === 1 ? `${number}. ${san}` : `${number}… ${san}`
}

/** Numbers a line of SAN moves starting at {@code firstPly}. */
export function formatVariation(firstPly: number, sans: string[]) {
  return sans
    .map((san, offset) => {
      const ply = firstPly + offset
      if (ply % 2 === 1) return `${Math.ceil(ply / 2)}. ${san}`
      return offset === 0 ? `${Math.ceil(ply / 2)}… ${san}` : san
    })
    .join(' ')
}

export function formatLineScore(line: EngineLine, sideToMove: 'white' | 'black') {
  const sign = sideToMove === 'white' ? 1 : -1
  return formatEngineScore(line.cp === null ? null : line.cp * sign, line.mate === null ? null : line.mate * sign) ?? '—'
}

export function afterScore(finding: JudgedMove, mover: 'white' | 'black') {
  if (finding.afterTerminal === 'checkmate') return 'Checkmate'
  if (finding.afterTerminal === 'stalemate') return 'Stalemate'
  const line = finding.after[0]
  if (!line) return '—'
  return formatLineScore(line, mover === 'white' ? 'black' : 'white')
}

/** The flag of a labelled move made with little time left (docs/specs/game-test-mode.md, decision 11). */
export function timePressureText(secondsLeft: number) {
  return `Time pressure: ${secondsLeft} ${secondsLeft === 1 ? 'second' : 'seconds'} left when this move began.`
}

export function titleCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value))
}
