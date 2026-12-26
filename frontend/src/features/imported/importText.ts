import { countText } from '../../shared/ui/countText'
import { ImportRequestError, MAX_TEXT, type ImportDetail, type ImportedGame, type ImportedPosition, type ImportSkipReason } from './importApi'

export type SessionFailure = (failure: 'not_connected' | 'session_unavailable') => void

/** Hands a lost session to the shell; true when it did. */
export function reportSessionFailure(error: unknown, onSessionFailure: SessionFailure) {
  if (error instanceof ImportRequestError && (error.code === 'not_connected' || error.code === 'session_unavailable')) {
    onSessionFailure(error.code)
    return true
  }
  return false
}

/** `3 games and 12 positions`, leaving out what there is none of. */
export function contentText(games: number, positions: number) {
  const parts = [
    ...(games > 0 ? [countText(games, 'game', 'games')] : []),
    ...(positions > 0 ? [countText(positions, 'position', 'positions')] : []),
  ]
  return parts.length === 0 ? 'Nothing' : parts.join(' and ')
}

const SKIP_TEXT: Record<ImportSkipReason, string> = {
  illegal_move: 'this move cannot be read or is not legal',
  unreadable_position: 'this position cannot be read',
  other_variant: 'not standard chess',
  no_moves: 'a game without moves',
  too_long: 'more than 600 moves',
}

export function skipText(reason: ImportSkipReason, detail: string | null) {
  return detail === null ? SKIP_TEXT[reason] : `${SKIP_TEXT[reason]}: ${detail}`
}

export const TEXT_TOO_LONG = `This text is longer than ${MAX_TEXT.toLocaleString('en-US')} characters. Import it in parts.`

export const FILE_UNREADABLE = 'This file could not be read. Choose a text file with games in PGN or positions as FEN.'

/** A chosen file's text, or why it cannot be used. Older PGN files are often not UTF-8, so those are read as Windows-1252. */
export async function readImportFile(file: File): Promise<{ kind: 'read'; text: string } | { kind: 'failed'; reason: string }> {
  // A character takes at most four bytes, so a larger file is refused without reading it.
  if (file.size > 4 * MAX_TEXT) return { kind: 'failed', reason: TEXT_TOO_LONG }
  const bytes = await file.arrayBuffer()
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes)
  }
  if (text.length > MAX_TEXT) return { kind: 'failed', reason: TEXT_TOO_LONG }
  // Text holds no NUL characters; pictures, archives and PDFs do.
  if (text.trim() === '' || text.includes('\0')) return { kind: 'failed', reason: FILE_UNREADABLE }
  return { kind: 'read', text }
}

export function importFailureText(error: unknown, fallback: string) {
  switch (error instanceof ImportRequestError ? error.code : null) {
    case 'empty': return 'Nothing in this text can be imported. Paste games in PGN or positions as FEN, one on each line.'
    case 'too_large': return 'This text holds more than 2,000 games and positions. Import it in parts.'
    case 'too_many': return 'You already have 200 imports. Delete one to make room.'
    case 'analysis_busy': return 'One of its games is being analyzed. Cancel the analysis or wait for it to finish, then delete the import.'
    case 'not_found': return 'This import is no longer stored.'
    default: return `${fallback} Try again.`
  }
}

export function playerText(name: string, rating: number | null) {
  return rating === null ? name : `${name} (${rating})`
}

/** `1-0 · 1851.06.21 · Casual Game · 23 moves`, leaving out what the PGN did not say. */
export function gameFacts(game: ImportedGame) {
  return [
    game.result === '*' ? null : game.result,
    game.playedOn,
    game.event,
    countText(game.moves, 'move', 'moves'),
  ].filter((part) => part !== null).join(' · ')
}

/** The first position still to do, or null when all are done. */
export function nextToDo(positions: readonly ImportedPosition[]) {
  return positions.find((position) => position.progress === null) ?? null
}

/** `4 of 12 done: 3 solved, 1 shown`. */
export function progressText({ positions }: Pick<ImportDetail, 'positions'>) {
  const count = (progress: ImportedPosition['progress']) =>
    positions.filter((position) => position.progress === progress).length
  const done = positions.length - count(null)
  const parts = [
    ...(count('solved') > 0 ? [`${count('solved')} solved`] : []),
    ...(count('shown') > 0 ? [`${count('shown')} with the solution shown`] : []),
    ...(count('seen') > 0 ? [`${count('seen')} looked at`] : []),
  ]
  return `${done} of ${positions.length} done${parts.length === 0 ? '' : `: ${parts.join(', ')}`}.`
}

export const PROGRESS_TEXT: Record<NonNullable<ImportedPosition['progress']>, string> = {
  solved: 'solved',
  shown: 'solution shown',
  seen: 'looked at',
}
