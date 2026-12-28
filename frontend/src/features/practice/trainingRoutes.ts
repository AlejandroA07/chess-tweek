// The Training addresses and how a hash reads as a Training screen. Kept apart from the screens,
// so the shell can read routes without loading the screens' code.
import { movedBoardAddress, parseBoardRoute, type BoardLine } from './explorerRoute'
import { tacticGroupText } from '../puzzles/tacticGroups'
import { isTacticBandKey, isTacticFamilyKey, type TacticBandKey, type TacticFamilyKey, type TacticGroupKey } from '../puzzles/tacticPatternsApi'
import { isVariationKey, type OpeningsPuzzleLine, type OpeningsPuzzlePhase } from '../puzzles/openingsPuzzlesApi'
import { isWoodpeckerKind, type WoodpeckerKind } from '../puzzles/woodpeckerApi'

/** The Openings Puzzles page, which replaced Puzzle Loop. */
export const OPENINGS_PUZZLES = '#/training/openings-puzzles'

/** The Tactic patterns page: the families of forks, pins, skewers and discovered attacks (docs/specs/pattern-families.md). */
export const TACTIC_PATTERNS = '#/training/tactic-patterns'
/** The page's address while it was named Fork families (issue #234). */
const OLD_FORK_FAMILIES = /^#\/training\/fork-families(\/.*)?$/

/** The Woodpecker page; a set is solved at its kind below it (docs/specs/woodpecker-method.md). */
export const WOODPECKER = '#/training/woodpecker'

/** Play Stockfish, a game against the bot (docs/specs/bot-games.md). */
export const PLAY_A_GAME = '#/training/thinking/play'

export type ThinkingRoute =
  | { kind: 'home' }
  | { kind: 'guided' }
  | { kind: 'play' }
  | { kind: 'openings'; line: OpeningsPuzzleLine | null; phase: OpeningsPuzzlePhase | null }
  | { kind: 'game'; gameId: number | null; line?: BoardLine }
  | { kind: 'families'; family: TacticFamilyKey | null; group?: TacticGroupKey; band: TacticBandKey | null }
  | { kind: 'woodpecker'; set: WoodpeckerKind | null }

export const THINKING_HOME = '#/training/thinking'
export const GUIDED = '#/training/thinking/guided'
/** Puzzle Loop's old address; Openings Puzzles replaced it (docs/specs/openings-puzzles.md). */
export const PUZZLE_LOOP = '#/training/thinking/loop'

/** The address a retired Training address now opens, or null when the hash is not one. */
export function trainingRedirect(hash: string): string | null {
  if (hash === PUZZLE_LOOP) return OPENINGS_PUZZLES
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

/** The page of an opening's variation, or one of its packages, below the Openings Puzzles page. */
const OPENINGS_PUZZLE_PAGE = new RegExp(`^${literal(OPENINGS_PUZZLES)}/([^/]{1,400})/([^/]{1,400})(?:/(opening|middlegame))?$`)

/** A family's page, a group inside it, or a package of either, below the Tactic patterns page. */
const TACTIC_FAMILY_PAGE = new RegExp(`^${literal(TACTIC_PATTERNS)}/([a-z-]{1,20})(?:/([a-z.=_-]{3,400}))?(?:/([0-9]{3,4}-[0-9]{3,4}))?$`)

/** The Thinking Practice route for a hash, or null when the hash is not one. A retired address reads as its replacement. */
export function thinkingRoute(address: string): ThinkingRoute | null {
  const hash = trainingRedirect(address) ?? address
  if (hash === THINKING_HOME) return { kind: 'home' }
  if (hash === GUIDED) return { kind: 'guided' }
  if (hash === PLAY_A_GAME) return { kind: 'play' }
  if (hash === OPENINGS_PUZZLES) return { kind: 'openings', line: null, phase: null }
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
  const openings = OPENINGS_PUZZLE_PAGE.exec(hash)
  if (openings !== null) {
    let line: OpeningsPuzzleLine
    try {
      line = { opening: decodeURIComponent(openings[1]), variation: decodeURIComponent(openings[2]) }
    } catch {
      return null
    }
    if (!isVariationKey(line.opening) || !isVariationKey(line.variation)) return null
    return { kind: 'openings', line, phase: (openings[3] as OpeningsPuzzlePhase | undefined) ?? null }
  }
  return null
}
