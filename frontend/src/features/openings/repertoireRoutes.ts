// The repertoire addresses, apart from the repertoire client so the app shell can read them
// without loading it.
import { isUci } from '../../shared/api/jsonChecks'

export type RepertoireRoute =
  | { kind: 'list'; start: string[] }
  | { kind: 'builder'; id: number; moves: string[] }
  | { kind: 'train'; target: TrainTarget }

/** What training plays: one repertoire, or every one connected to an opening of My Openings. */
export type TrainTarget = { kind: 'repertoire'; id: number } | { kind: 'opening'; key: string }

export const REPERTOIRES = '#/openings/repertoires'

/** The most moves a repertoire can start after, as the server checks it. */
export const MAX_START_MOVES = 40

export function repertoireHref(id: number, moves: readonly string[] = []) {
  return `${REPERTOIRES}/${id}${moves.length > 0 ? `/line/${moves.join(',')}` : ''}`
}

/** The training page of one repertoire, or of an opening's repertoires together. */
export function trainHref(target: TrainTarget) {
  return target.kind === 'repertoire' ? `${REPERTOIRES}/${target.id}/train` : `${REPERTOIRES}/opening/${target.key}/train`
}

/** The page for a new repertoire that starts after these moves from the standard start. */
export function newRepertoireHref(start: readonly string[]) {
  return start.length === 0 ? REPERTOIRES : `${REPERTOIRES}/new/line/${start.join(',')}`
}

/** Parses `#/openings/repertoires[/new/line/…|/opening/{key}/train|/{id}[/train|/line/…]]`; null for any other hash. */
export function parseRepertoireRoute(hash: string): RepertoireRoute | null {
  if (hash === REPERTOIRES) return { kind: 'list', start: [] }
  const created = /^#\/openings\/repertoires\/new\/line\/([a-h1-8qrbn,]+)$/.exec(hash)
  if (created !== null) {
    const start = created[1].split(',')
    return start.length <= MAX_START_MOVES && start.every(isUci) ? { kind: 'list', start } : null
  }
  const all = /^#\/openings\/repertoires\/opening\/([A-Za-z0-9_-]{1,120})\/train$/.exec(hash)
  if (all !== null) return { kind: 'train', target: { kind: 'opening', key: all[1] } }
  const one = /^#\/openings\/repertoires\/([1-9][0-9]{0,15})\/train$/.exec(hash)
  if (one !== null) return { kind: 'train', target: { kind: 'repertoire', id: Number(one[1]) } }
  const match = /^#\/openings\/repertoires\/([1-9][0-9]{0,15})(?:\/line\/([a-h1-8qrbn,]+))?$/.exec(hash)
  if (match === null) return null
  const moves = match[2] === undefined ? [] : match[2].split(',')
  if (moves.length > 200 || !moves.every(isUci)) return null
  return { kind: 'builder', id: Number(match[1]), moves }
}
