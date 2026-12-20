// The Puzzles addresses and how a hash reads as a Puzzles screen. Kept apart from the screens,
// so the shell can read routes without loading the screens' code.
import { isGroupKey, isNewOrder, isSiteFilter, type GroupKind, type NewOrder, type SiteFilter } from './ownPuzzleApi'
import { ACTIVE_LISTS, isPackageKey, type ActiveList, type CategoryKind, type RatingPackageKey, type TrainingList } from './puzzles'

/** The hash segment of each list a Practice Session covers. */
export const LIST_SLUGS: Record<ActiveList, string> = {
  hard_to_solve: 'hard-to-solve',
  wrong_moves: 'wrong-moves',
  worth_repeating: 'worth-repeating',
  retiring: 'retiring',
}

export const LIST_SLUG_OR_MASTERED: Record<TrainingList, string> = { ...LIST_SLUGS, mastered: 'mastered' }
const MAX_PUZZLE_ID = Number.MAX_SAFE_INTEGER

export type LadderRoute =
  | { kind: 'ladders' }
  | { kind: 'ladder'; pattern: string }
  | { kind: 'ladder-play'; pattern: string; ratingPackage: RatingPackageKey }
  | { kind: 'ladder-fast'; pattern: string }

const PATTERN = '([A-Za-z0-9_-]{1,120})'

/** The pattern-ladder route for a hash, or null when the hash is not one. */
export function ladderRoute(hash: string): LadderRoute | null {
  if (hash === '#/puzzles/ladders') return { kind: 'ladders' }
  const ladder = new RegExp(`^#/puzzles/ladders/${PATTERN}$`).exec(hash)
  if (ladder !== null) return { kind: 'ladder', pattern: ladder[1] }
  const fast = new RegExp(`^#/puzzles/ladders/${PATTERN}/fast$`).exec(hash)
  if (fast !== null) return { kind: 'ladder-fast', pattern: fast[1] }
  const play = new RegExp(`^#/puzzles/ladders/${PATTERN}/([a-z0-9-]{1,20})$`).exec(hash)
  if (play !== null && isPackageKey(play[2])) {
    return { kind: 'ladder-play', pattern: play[1], ratingPackage: play[2] }
  }
  return null
}

export type OwnRoute =
  | { kind: 'own-dashboard' }
  | { kind: 'own-new'; site: SiteFilter; order: NewOrder }
  | { kind: 'own-discarded' }
  | { kind: 'own-list'; list: TrainingList }
  | { kind: 'own-solve'; site: SiteFilter; order: NewOrder; first: number | null }
  | { kind: 'own-repetition' }
  | { kind: 'own-session'; list: ActiveList }
  | { kind: 'own-mastered' }
  | { kind: 'own-mastered-practice'; group: GroupKind; key: string }

/** The Own Puzzles route for a `#/puzzles/own…` hash, or null when it is not one. */
export function ownPuzzleRoute(hash: string): OwnRoute | null {
  if (hash === '#/puzzles/own') return { kind: 'own-dashboard' }
  if (hash === '#/puzzles/own/new') return { kind: 'own-new', site: 'all', order: 'newest' }
  if (hash === '#/puzzles/own/discarded') return { kind: 'own-discarded' }
  if (hash === '#/puzzles/own/repetition') return { kind: 'own-repetition' }
  if (hash === '#/puzzles/own/repetition/mastered') return { kind: 'own-mastered' }
  const newList = /^#\/puzzles\/own\/new\/([a-z]+)\/([a-z]+)$/.exec(hash)
  if (newList !== null) {
    return isSiteFilter(newList[1]) && isNewOrder(newList[2])
      ? { kind: 'own-new', site: newList[1], order: newList[2] }
      : null
  }
  const solve = /^#\/puzzles\/own\/solve\/([a-z]+)\/([a-z]+)(?:\/([1-9][0-9]{0,15}))?$/.exec(hash)
  if (solve !== null) {
    const first = solve[3] === undefined ? null : Number(solve[3])
    if (!isSiteFilter(solve[1]) || !isNewOrder(solve[2]) || (first !== null && first > MAX_PUZZLE_ID)) return null
    return { kind: 'own-solve', site: solve[1], order: solve[2], first }
  }
  const list = (Object.keys(LIST_SLUG_OR_MASTERED) as TrainingList[])
    .find((candidate) => hash === `#/puzzles/own/lists/${LIST_SLUG_OR_MASTERED[candidate]}`)
  if (list !== undefined) return { kind: 'own-list', list }
  const session = ACTIVE_LISTS.find((candidate) => hash === `#/puzzles/own/repetition/${LIST_SLUGS[candidate]}`)
  if (session !== undefined) return { kind: 'own-session', list: session }
  const mastered = /^#\/puzzles\/own\/repetition\/mastered\/(opening|phase|tactic)\/([^/]{1,600})$/.exec(hash)
  if (mastered !== null) {
    const group = mastered[1] as GroupKind
    let key: string
    try {
      key = decodeURIComponent(mastered[2])
    } catch {
      return null
    }
    return isGroupKey(group, key) ? { kind: 'own-mastered-practice', group, key } : null
  }
  return null
}

export type PuzzleRoute =
  | { kind: 'dashboard' }
  | { kind: 'themes' }
  | { kind: 'openings' }
  | { kind: 'my-openings' }
  | { kind: 'random' }
  | { kind: 'category'; category: CategoryKind; key: string }
  | { kind: 'repetition' }
  | { kind: 'mastered' }
  | { kind: 'session'; list: ActiveList }
  | { kind: 'mastered-practice'; category: CategoryKind; key: string }
  | LadderRoute
  | OwnRoute

/** The Puzzles sub-navigation; Planned entries are listed but not linked until they exist. */
export const PUZZLE_SECTIONS: { label: string; href: string | null }[] = [
  { label: 'Puzzles Dashboard', href: '#/puzzles' },
  { label: 'Themes', href: '#/puzzles/themes' },
  { label: 'Openings', href: '#/puzzles/openings' },
  { label: 'Pattern ladders', href: '#/puzzles/ladders' },
  { label: 'Own Puzzles', href: '#/puzzles/own' },
  { label: 'Repetition: normal puzzles', href: '#/puzzles/repetition' },
  { label: 'Repetition: own puzzles', href: '#/puzzles/own/repetition' },
]

/** The Puzzles route for a hash, or null when the hash is not a Puzzles route. */
export function puzzleRoute(hash: string): PuzzleRoute | null {
  if (hash === '#/puzzles/own' || hash.startsWith('#/puzzles/own/')) return ownPuzzleRoute(hash)
  if (hash === '#/puzzles/ladders' || hash.startsWith('#/puzzles/ladders/')) return ladderRoute(hash)
  if (hash === '#/puzzles') return { kind: 'dashboard' }
  if (hash === '#/puzzles/themes') return { kind: 'themes' }
  if (hash === '#/puzzles/openings') return { kind: 'openings' }
  if (hash === '#/puzzles/openings/mine') return { kind: 'my-openings' }
  if (hash === '#/puzzles/random') return { kind: 'random' }
  if (hash === '#/puzzles/repetition') return { kind: 'repetition' }
  if (hash === '#/puzzles/repetition/mastered') return { kind: 'mastered' }
  const list = ACTIVE_LISTS.find((candidate) => hash === `#/puzzles/repetition/${LIST_SLUGS[candidate]}`)
  if (list !== undefined) return { kind: 'session', list }
  const mastered = /^#\/puzzles\/repetition\/mastered\/(theme|opening-family|opening-variation)\/([A-Za-z0-9_-]{1,120})$/
    .exec(hash)
  if (mastered !== null) {
    return { kind: 'mastered-practice', category: mastered[1] as CategoryKind, key: mastered[2] }
  }
  const match = /^#\/puzzles\/category\/(theme|opening-family|opening-variation)\/([A-Za-z0-9_-]{1,120})$/
    .exec(hash)
  return match === null
    ? null
    : { kind: 'category', category: match[1] as CategoryKind, key: match[2] }
}
