import type { Woodpecker, WoodpeckerCycle, WoodpeckerEntry, WoodpeckerKind, WoodpeckerSet } from './woodpeckerApi'
import { PuzzleRequestError } from './puzzles'

/** The words of the Woodpecker page (docs/specs/woodpecker-method.md). */

export const WOODPECKER_KINDS: Record<WoodpeckerKind, { name: string; detail: string }> = {
  mixed: {
    name: 'Mixed',
    detail: '500 puzzles from every phase of the game: the same number for every tactic, and a smaller share of mates.',
  },
  middlegame: {
    name: 'Middlegame',
    detail: '500 middlegame puzzles: the same number for every tactic, and a smaller share of mates.',
  },
  opening: {
    name: 'Opening',
    detail: 'Up to 500 opening puzzles from the openings on My Openings, each from the side you play.',
  },
}

export function currentCycle(set: WoodpeckerSet): WoodpeckerCycle {
  return set.cycles[set.cycles.length - 1]
}

/** Why a set or a cycle did not start. */
export function startFailureText(error: unknown, kind: WoodpeckerKind) {
  if (!(error instanceof PuzzleRequestError) || error.code !== 'no_puzzle_available') {
    return 'That could not be started. Nothing has changed; try again.'
  }
  return kind === 'opening'
    ? 'The library has no puzzles for this set. It uses the openings on My Openings.'
    : 'The library has no puzzles for this set.'
}

/** The set in use, then the earlier ones, without those that have no puzzle done. */
export function setsWithResults({ current, earlier }: WoodpeckerEntry) {
  return [...(current === null ? [] : [current]), ...earlier].filter(({ cycles }) => cycles[0].done > 0)
}

/** The Practice card's status: where each set in use stands. */
export function woodpeckerText({ kinds }: Woodpecker) {
  const sets = kinds.flatMap(({ kind, current }) => current === null || current.status === 'finished' ? [] : [
    `${WOODPECKER_KINDS[kind].name}: cycle ${currentCycle(current).number}, ${currentCycle(current).done} of ${current.size}`,
  ])
  if (sets.length > 0) return sets.join(' · ')
  return kinds.some(({ current }) => current !== null) ? 'Every set is finished' : 'No set started yet'
}

export function daysText(days: number) {
  return days === 1 ? '1 day' : `${days} days`
}

/** Where a running cycle stands against its days. They count again from the start until a puzzle is done. */
export function daysLeftText({ startedAt, days, targetDays, done }: WoodpeckerCycle) {
  if (startedAt === null || done === 0) return `${daysText(targetDays)}, counted from the first puzzle`
  if (days > targetDays) return `Day ${days}, ${daysText(days - targetDays)} over the target of ${targetDays}`
  if (days === targetDays) return `Day ${days} of ${targetDays}, the last day`
  return `Day ${days} of ${targetDays}, ${daysText(targetDays - days)} left`
}

/** A solving time, such as "2 h 5 min", "3 min 20 s" or "45 s". */
export function solvingTime(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000)
  const minutes = Math.floor(seconds / 60)
  if (minutes === 0) return `${seconds} s`
  if (minutes < 60) return `${minutes} min ${seconds % 60} s`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** The average solving time of the cycle's puzzles so far, solved and missed; null before the first. */
export function averageMillis({ done, elapsedMillis }: WoodpeckerCycle) {
  return done === 0 ? null : elapsedMillis / done
}

/** The cycle's target solving time for one puzzle; null in cycle 1, which has none. */
export function targetPerPuzzle({ targetMillis }: WoodpeckerCycle, size: number) {
  return targetMillis === null ? null : targetMillis / size
}

/** How many puzzles a day, today included, end a running cycle within its days; null when they are over. */
export function puzzlesPerDay({ days, targetDays, done }: WoodpeckerCycle, size: number) {
  const daysLeft = done === 0 ? targetDays : targetDays - days + 1
  return daysLeft < 1 ? null : Math.ceil((size - done) / daysLeft)
}

/** The share of puzzles solved, rounded down so that 100% means all of them. */
export function accuracy({ done, solved }: { done: number; solved: number }) {
  return done === 0 ? '–' : `${Math.floor(solved * 100 / done)}%`
}

const SPECIAL_THEMES: Record<string, string> = {
  attackingF2F7: 'Attacking f2 or f7',
  xRayAttack: 'X-ray attack',
  pillsburysMate: 'Pillsbury’s mate',
  morphysMate: 'Morphy’s mate',
  mate: 'Other mates in one to four',
}

/** What puzzles were picked for, in words: "discoveredAttack" is "Discovered attack". An opening has its name. */
export function pickedForText(theme: string) {
  // A theme starts with a small letter, an opening's name with a capital.
  if (/^\p{Lu}/u.test(theme)) return theme
  const special = Object.hasOwn(SPECIAL_THEMES, theme) ? SPECIAL_THEMES[theme] : undefined
  if (special !== undefined) return special
  const words = theme.replace(/([A-Z])/g, ' $1').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
