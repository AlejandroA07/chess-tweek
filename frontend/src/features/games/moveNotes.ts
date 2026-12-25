import type { MoveCause, MoveNoteResponse, MoveNotesResponse } from '../../shared/api/apiTypes'
import { gameApiPath, isGameRef, type GameRef } from './gameRef'
import { ReviewRequestError } from './reviewData'

/** The owner's answers at one move, with one-tap causes (docs/specs/game-test-mode.md, decisions 7 and 10). */
export type MoveNote = MoveNoteResponse
export type { MoveCause }

export const MAX_ANSWER = 2_000

export const CAUSES: { value: MoveCause; text: string }[] = [
  { value: 'missed_tactic', text: 'Missed a tactic' },
  { value: 'miscalculated', text: 'Miscalculated' },
  { value: 'missed_threat', text: 'Did not see the threat' },
  { value: 'time_pressure', text: 'Time pressure' },
  { value: 'wrong_plan', text: 'Wrong plan' },
]

export function emptyNote(ply: number): MoveNote {
  return { ply, whyPlayed: '', whyBad: '', whyBetter: '', takeaway: '', causes: [] }
}

export async function loadMoveNotes(game: GameRef, signal?: AbortSignal): Promise<MoveNote[]> {
  const response = await request(game, '', { headers: { Accept: 'application/json' }, signal })
  return (await response.json() as MoveNotesResponse).notes
}

/** Stores a move's note; a note without any answer or cause is removed. */
export async function saveMoveNote(game: GameRef, note: MoveNote): Promise<void> {
  const { ply, ...body } = note
  await request(game, `/${ply}`, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** The causes the owner tapped in this game, most common first. */
export function commonCauses(notes: readonly MoveNote[]) {
  return CAUSES
    .map((cause) => ({ ...cause, count: notes.filter((note) => note.causes.includes(cause.value)).length }))
    .filter((cause) => cause.count > 0)
    .sort((a, b) => b.count - a.count)
}

async function request(game: GameRef, path: string, init: RequestInit) {
  if (!isGameRef(game.source, game.id)) throw new ReviewRequestError('game_not_found')
  const response = await fetch(`${gameApiPath(game)}/notes${path}`, { ...init, credentials: 'same-origin' })
  if (!response.ok) throw new ReviewRequestError(response.status === 401 ? 'not_connected' : 'review_unavailable')
  return response
}
