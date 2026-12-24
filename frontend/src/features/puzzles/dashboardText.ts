// The puzzle status lines that the Dashboard shares with the Puzzles and Training pages. Plain
// text, kept apart from those pages so the Dashboard loads without their screens.
import { countText } from '../../shared/ui/countText'
import type { OpeningsPuzzleOverview } from './openingsPuzzlesApi'

/** Every completed puzzle sits in exactly one Training List, Mastered included. */
export function completedText(completed: number) {
  return completed === 0 ? 'No puzzles completed yet' : `${countText(completed, 'puzzle', 'puzzles')} completed`
}

/**
 * The Openings Puzzles status: each opening's percentage done, for example "London System 12% ·
 * Caro-Kann Defense 3% done", or that the index is still being built after startup.
 */
export function openingsText(overview: OpeningsPuzzleOverview) {
  if (overview.preparing) return 'Preparing, ready in a few seconds'
  if (overview.openings.every((opening) => opening.variations.every((variation) => variation.puzzles === 0))) {
    return 'No puzzles yet: import the Lichess puzzles in Settings'
  }
  return `${overview.openings.map((opening) => `${opening.name} ${opening.percentDone}%`).join(' · ')} done`
}
