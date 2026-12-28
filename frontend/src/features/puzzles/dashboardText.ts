// The puzzle status lines that the Dashboard shares with the Puzzles and Training pages. Plain
// text, kept apart from those pages so the Dashboard loads without their screens.
import { countText } from '../../shared/ui/countText'

/** Every completed puzzle sits in exactly one Training List, Mastered included. */
export function completedText(completed: number) {
  return completed === 0 ? 'No puzzles completed yet' : `${countText(completed, 'puzzle', 'puzzles')} completed`
}
