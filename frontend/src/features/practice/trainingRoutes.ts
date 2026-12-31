// The Practice addresses and how a hash reads as a Practice screen. Kept apart from the screens,
// so the shell can read routes without loading the screens' code.
import { movedBoardAddress, parseBoardRoute, type BoardLine } from './explorerRoute'
import { isWoodpeckerKind, type WoodpeckerKind } from '../puzzles/woodpeckerApi'

/** Tactical recognition: sets of puzzles of one tactic (docs/specs/tactical-recognition.md). */
export const TACTICAL_RECOGNITION = '#/training/tactical-recognition'
/** The page while it was named Tactic patterns, and Fork families before it (issue #234), with its former pages. */
const OLD_TACTICS = /^#\/training\/(tactic-patterns|fork-families)(\/.*)?$/

/** The Woodpecker page; an address below it opens it with that set (docs/specs/woodpecker-method.md). */
export const WOODPECKER = '#/training/woodpecker'

/** Play against Stockfish, a game against the bot (docs/specs/bot-games.md). */
export const PLAY_A_GAME = '#/training/thinking/play'

export type ThinkingRoute =
  | { kind: 'home' }
  | { kind: 'play' }
  | { kind: 'game'; gameId: number | null; line?: BoardLine }
  | { kind: 'tactics' }
  | { kind: 'woodpecker'; set: WoodpeckerKind | null }

export const THINKING_HOME = '#/training/thinking'
/** Guided Reasoning, removed (docs/specs/puzzle-questions.md): it practised the Own Puzzles in Hard to Solve. */
const OLD_GUIDED = '#/training/thinking/guided'
const OWN_HARD_TO_SOLVE = '#/puzzles/own/repetition/hard-to-solve'
/** The addresses of Openings Puzzles and of Puzzle Loop before it, both removed (docs/specs/openings-puzzles.md). */
const OLD_OPENINGS_PUZZLES = /^#\/training\/(openings-puzzles(\/.*)?|thinking\/loop)$/

/** The address a retired Practice address now opens, or null when the hash is not one. */
export function trainingRedirect(hash: string): string | null {
  if (OLD_OPENINGS_PUZZLES.test(hash)) return THINKING_HOME
  if (hash === OLD_GUIDED) return OWN_HARD_TO_SOLVE
  const board = movedBoardAddress(hash)
  if (board !== null) return board
  return OLD_TACTICS.test(hash) ? TACTICAL_RECOGNITION : null
}

/** The Thinking Practice route for a hash, or null when the hash is not one. A retired address reads as its replacement. */
export function thinkingRoute(address: string): ThinkingRoute | null {
  const hash = trainingRedirect(address) ?? address
  if (hash === THINKING_HOME) return { kind: 'home' }
  if (hash === PLAY_A_GAME) return { kind: 'play' }
  const board = parseBoardRoute(hash)
  if (board !== null) return { kind: 'game', ...board }
  if (hash === TACTICAL_RECOGNITION) return { kind: 'tactics' }
  if (hash === WOODPECKER) return { kind: 'woodpecker', set: null }
  if (hash.startsWith(`${WOODPECKER}/`)) {
    const set = hash.slice(WOODPECKER.length + 1)
    return isWoodpeckerKind(set) ? { kind: 'woodpecker', set } : null
  }
  return null
}
