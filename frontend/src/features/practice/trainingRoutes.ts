// The Practice addresses and how a hash reads as a Practice screen. Kept apart from the screens,
// so the shell can read routes without loading the screens' code.
import { movedBoardAddress, parseBoardRoute, type BoardLine } from './explorerRoute'
import { tacticGroupText } from '../puzzles/tacticGroups'
import { isTacticBandKey, isTacticFamilyKey, type TacticBandKey, type TacticFamilyKey, type TacticGroupKey } from '../puzzles/tacticPatternsApi'
import { isWoodpeckerKind, type WoodpeckerKind } from '../puzzles/woodpeckerApi'

/** The Tactic patterns page: the families of forks, pins, skewers and discovered attacks (docs/specs/pattern-families.md). */
export const TACTIC_PATTERNS = '#/training/tactic-patterns'
/** The page's address while it was named Fork families (issue #234). */
const OLD_FORK_FAMILIES = /^#\/training\/fork-families(\/.*)?$/

/** The Woodpecker page; an address below it opens it with that set (docs/specs/woodpecker-method.md). */
export const WOODPECKER = '#/training/woodpecker'

/** Play against Stockfish, a game against the bot (docs/specs/bot-games.md). */
export const PLAY_A_GAME = '#/training/thinking/play'

export type ThinkingRoute =
  | { kind: 'home' }
  | { kind: 'play' }
  | { kind: 'game'; gameId: number | null; line?: BoardLine }
  | { kind: 'families'; family: TacticFamilyKey | null; group?: TacticGroupKey; band: TacticBandKey | null }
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
  const forkFamilies = OLD_FORK_FAMILIES.exec(hash)
  if (forkFamilies !== null) return `${TACTIC_PATTERNS}${forkFamilies[1] ?? ''}`
  return null
}

/** Text matched literally inside a regular expression. */
function literal(text: string) {
  return text.replace(/[.*+?^$()|[\]{}\\/]/g, '\\$&')
}

/** A family's page, a group inside it, or a package of either, below the Tactic patterns page. */
const TACTIC_FAMILY_PAGE = new RegExp(`^${literal(TACTIC_PATTERNS)}/([a-z-]{1,20})(?:/([a-z.=_-]{3,400}))?(?:/([0-9]{3,4}-[0-9]{3,4}))?$`)

/** The Thinking Practice route for a hash, or null when the hash is not one. A retired address reads as its replacement. */
export function thinkingRoute(address: string): ThinkingRoute | null {
  const hash = trainingRedirect(address) ?? address
  if (hash === THINKING_HOME) return { kind: 'home' }
  if (hash === PLAY_A_GAME) return { kind: 'play' }
  const board = parseBoardRoute(hash)
  if (board !== null) return { kind: 'game', ...board }
  if (hash === TACTIC_PATTERNS) return { kind: 'families', family: null, band: null }
  if (hash === WOODPECKER) return { kind: 'woodpecker', set: null }
  if (hash.startsWith(`${WOODPECKER}/`)) {
    const set = hash.slice(WOODPECKER.length + 1)
    return isWoodpeckerKind(set) ? { kind: 'woodpecker', set } : null
  }
  const family = TACTIC_FAMILY_PAGE.exec(hash)
  if (family !== null) {
    // A part that is not in the address is undefined.
    const [, name, group, band] = family as (string | undefined)[]
    if (!isTacticFamilyKey(name)) return null
    if (group !== undefined && tacticGroupText(name, group) === null) return null
    if (band !== undefined && !isTacticBandKey(band)) return null
    return { kind: 'families', family: name, ...(group === undefined ? {} : { group }), band: band ?? null }
  }
  return null
}
