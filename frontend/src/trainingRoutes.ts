// The Training addresses and how a hash reads as a Training screen. Kept apart from the screens,
// so the shell can read routes without loading the screens' code.
import { GUIDED_GAME } from './guidedGameRoute'
import { guideCard, THINKING_GUIDE, type GuideCardKey } from './guideCards'
import { isVariationKey, type OpeningsPuzzlePhase } from './openingsPuzzlesApi'

/** The Openings Puzzles page, which replaced Puzzle Loop. */
export const OPENINGS_PUZZLES = '#/training/openings-puzzles'

export type ThinkingRoute =
  | { kind: 'home' }
  | { kind: 'guided' }
  | { kind: 'openings'; variation: string | null; phase: OpeningsPuzzlePhase | null }
  | { kind: 'game'; gameId: number | null }
  | { kind: 'guide'; card: GuideCardKey | null }

export const THINKING_HOME = '#/training/thinking'
export const GUIDED = '#/training/thinking/guided'
export { THINKING_GUIDE }
/** Puzzle Loop's old address; Openings Puzzles replaced it (docs/planning/14-openings-puzzles.md). */
export const PUZZLE_LOOP = '#/training/thinking/loop'
/** The Grandmaster Thinking Method's old address; the Thinking Guide replaced it (docs/planning/15-thinking-guide.md). */
export const OLD_COURSE = '#/training'
const OLD_LESSON = /^#\/training\/lessons\/[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The address a retired Training address now opens, or null when the hash is not one. */
export function trainingRedirect(hash: string): string | null {
  if (hash === PUZZLE_LOOP) return OPENINGS_PUZZLES
  if (hash === OLD_COURSE || OLD_LESSON.test(hash)) return THINKING_GUIDE
  return null
}

/** Text matched literally inside a regular expression. */
function literal(text: string) {
  return text.replace(/[.*+?^$()|[\]{}\\/]/g, '\\$&')
}

/** A variation's page or one of its packages, below the Openings Puzzles page. */
const OPENINGS_PUZZLE_PAGE = new RegExp(`^${literal(OPENINGS_PUZZLES)}/([^/]{1,400})(?:/(opening|middlegame))?$`)

/** The Thinking Practice route for a hash, or null when the hash is not one. A retired address reads as its replacement. */
export function thinkingRoute(address: string): ThinkingRoute | null {
  const hash = trainingRedirect(address) ?? address
  if (hash === THINKING_HOME) return { kind: 'home' }
  if (hash === GUIDED) return { kind: 'guided' }
  if (hash === OPENINGS_PUZZLES) return { kind: 'openings', variation: null, phase: null }
  if (hash === GUIDED_GAME) return { kind: 'game', gameId: null }
  if (hash === THINKING_GUIDE) return { kind: 'guide', card: null }
  if (hash.startsWith(`${THINKING_GUIDE}/`)) {
    const card = guideCard(hash.slice(THINKING_GUIDE.length + 1))
    return card === null ? null : { kind: 'guide', card: card.key }
  }
  const openings = OPENINGS_PUZZLE_PAGE.exec(hash)
  if (openings !== null) {
    let variation: string
    try {
      variation = decodeURIComponent(openings[1])
    } catch {
      return null
    }
    if (!isVariationKey(variation)) return null
    return { kind: 'openings', variation, phase: (openings[2] as OpeningsPuzzlePhase | undefined) ?? null }
  }
  const saved = /^#\/training\/thinking\/game\/([1-9][0-9]{0,14})$/.exec(hash)
  return saved === null ? null : { kind: 'game', gameId: Number(saved[1]) }
}
