// The My Openings status line, shared by the Dashboard and the Openings dashboard. Plain text,
// kept apart from those pages so the Dashboard loads without their screens.
import type { NoteEntry } from './openingExplorer'

export function notesText(entries: readonly NoteEntry[]) {
  if (entries.length === 0) return 'No notes yet'
  const positions = entries.length === 1 ? '1 position with notes' : `${entries.length} positions with notes`
  const openings = new Set(entries.flatMap((entry) => entry.opening === null ? [] : [entry.opening])).size
  if (openings === 0) return positions
  return `${positions} in ${openings === 1 ? '1 opening' : `${openings} openings`}`
}
