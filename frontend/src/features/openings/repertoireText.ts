// What the repertoire pages share: naming a failed request, and short texts about a repertoire.
import { ExplorerRequestError, type ExplorerFailure, type Line } from './openingExplorer'
import { MAX_REPERTOIRES, RepertoireRequestError, type RepertoireColor, type RepertoireFailure } from './repertoireApi'

export type SessionFailure = 'not_connected' | 'session_unavailable'
export type OnSessionFailure = (failure: SessionFailure) => void

/** Stands for "no opening chosen" where an opening's key would be, which is never empty. */
export const NO_OPENING = ''

/** Why a request failed: a repertoire request or a Lichess explorer request. */
export type Failure = RepertoireFailure | ExplorerFailure['kind']

/**
 * Hands a lost session to the app and returns null; returns any other failure's code, or null for
 * a cancelled request.
 */
export function otherFailure(error: unknown, onSessionFailure: OnSessionFailure): Failure | null {
  if (error instanceof DOMException && error.name === 'AbortError') return null
  const code: Failure = error instanceof RepertoireRequestError ? error.code
    : error instanceof ExplorerRequestError ? error.failure.kind
      : 'unavailable'
  if (code === 'not_connected' || code === 'session_unavailable') {
    onSessionFailure(code)
    return null
  }
  return code
}

/**
 * As otherFailure, but a missing Lichess connection is also shown where the Lichess games
 * would be: the profile works without Lichess, so the repertoire goes on (decision 14).
 */
export function statsFailure(error: unknown, onSessionFailure: OnSessionFailure): Failure | null {
  const lichessMissing = error instanceof ExplorerRequestError ? error.failure.kind === 'not_connected'
    : error instanceof RepertoireRequestError && error.code === 'not_connected'
  if (lichessMissing) {
    onSessionFailure('not_connected')
    return 'not_connected'
  }
  return otherFailure(error, onSessionFailure)
}

export function failureText(code: Failure): string {
  switch (code) {
    case 'not_found': return 'This repertoire no longer exists.'
    case 'name_taken': return 'You already have a repertoire with this name and subname. Give this one another subname.'
    case 'too_many': return `You have the most repertoires Chess Tweek keeps (${MAX_REPERTOIRES}). Delete one to make another.`
    case 'too_many_moves': return 'This repertoire holds the most moves Chess Tweek keeps. Make another one for more lines.'
    case 'move_conflict': return 'You already have another move prepared in this line. The page now shows it.'
    case 'illegal_move': return 'That move is not legal here.'
    case 'invalid': return 'Chess Tweek could not accept this. Check what you entered.'
    default: return 'Chess Tweek could not reach its local service. Nothing has changed; try again.'
  }
}

export function colorName(color: RepertoireColor) {
  return color === 'white' ? 'White' : 'Black'
}

/** A repertoire's name with its subname, such as "London System (for blitz)". */
export function repertoireLabel({ name, subname }: { name: string; subname: string }) {
  return subname === '' ? name : `${name} (${subname})`
}

/** The position after a number of a line's moves. */
export function positionAt(line: Line, moves: number) {
  return moves === 0 ? line.start : line.moves[moves - 1]?.fen ?? line.fen
}
