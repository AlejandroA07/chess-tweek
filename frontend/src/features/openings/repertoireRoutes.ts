// The repertoire addresses, apart from the repertoire client so the app shell can read them
// without loading it.
import { isUci } from '../../shared/api/jsonChecks'

export type RepertoireRoute =
  | { kind: 'list'; start: string[] }
  | { kind: 'builder'; id: number; moves: string[] }
  | { kind: 'trainer'; sessionId: number }

export const REPERTOIRES = '#/openings/repertoires'

export function repertoireHref(id: number, moves: readonly string[] = []) {
  return `${REPERTOIRES}/${id}${moves.length > 0 ? `/line/${moves.join(',')}` : ''}`
}

/** The page for a new repertoire that starts after these moves from the standard start. */
export function newRepertoireHref(start: readonly string[]) {
  return start.length === 0 ? REPERTOIRES : `${REPERTOIRES}/new/line/${start.join(',')}`
}

/** Parses `#/openings/repertoires[/new/line/…|/training/{session}|/{id}[/line/…]]`; null for any other hash. */
export function parseRepertoireRoute(hash: string): RepertoireRoute | null {
  if (hash === REPERTOIRES) return { kind: 'list', start: [] }
  const created = /^#\/openings\/repertoires\/new\/line\/([a-h1-8qrbn,]+)$/.exec(hash)
  if (created !== null) {
    const start = created[1].split(',')
    return start.length <= 40 && start.every(isUci) ? { kind: 'list', start } : null
  }
  const training = /^#\/openings\/repertoires\/training\/([1-9][0-9]{0,15})$/.exec(hash)
  if (training !== null) return { kind: 'trainer', sessionId: Number(training[1]) }
  const match = /^#\/openings\/repertoires\/([1-9][0-9]{0,15})(?:\/line\/([a-h1-8qrbn,]+))?$/.exec(hash)
  if (match === null) return null
  const moves = match[2] === undefined ? [] : match[2].split(',')
  if (moves.length > 200 || !moves.every(isUci)) return null
  return { kind: 'builder', id: Number(match[1]), moves }
}
