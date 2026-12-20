// The status lines of dashboard cards that the Dashboard shares with other pages. Plain text
// helpers, kept apart from those pages so the Dashboard loads without their screens.
import type { NoteEntry } from '../features/openings/openingExplorer'
import type { OpeningsPuzzleOverview } from '../features/puzzles/openingsPuzzlesApi'

export function formatCount(value: number) {
  return value.toLocaleString('en-US')
}

export function countText(count: number, one: string, many: string) {
  return count === 1 ? `1 ${one}` : `${formatCount(count)} ${many}`
}

/** Every completed puzzle sits in exactly one Training List, Mastered included. */
export function completedText(completed: number) {
  return completed === 0 ? 'No puzzles completed yet' : `${countText(completed, 'puzzle', 'puzzles')} completed`
}

export function notesText(entries: readonly NoteEntry[]) {
  if (entries.length === 0) return 'No notes yet'
  const positions = entries.length === 1 ? '1 position with notes' : `${entries.length} positions with notes`
  const openings = new Set(entries.flatMap((entry) => entry.opening === null ? [] : [entry.opening])).size
  if (openings === 0) return positions
  return `${positions} in ${openings === 1 ? '1 opening' : `${openings} openings`}`
}

/**
 * The Openings Puzzles status: each opening's percentage done, for example "London System 12% ·
 * Caro-Kann Defense 3% done", or that the index is still being built after startup.
 */
export function openingsText(overview: OpeningsPuzzleOverview) {
  if (overview.preparing) return 'Preparing, ready in a few seconds'
  if (overview.openings.every((opening) => opening.variations.every((variation) => variation.puzzles === 0))) {
    return 'No puzzles yet: import the Lichess puzzles in Admin'
  }
  return `${overview.openings.map((opening) => `${opening.name} ${opening.percentDone}%`).join(' · ')} done`
}
