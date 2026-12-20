import { isTrainingRequestError } from '../../shared/api/trainingRequestError'

/** Shared parts of the Training pages: connection state, session failures, and move text. */

export type ConnectionState = 'checking' | 'disconnected' | 'connected' | 'unavailable'
export type SessionFailure = (failure: 'not_connected' | 'session_unavailable') => void

/** "29. Kxg7" style text for the move that produced the position after {@code fen}'s side. */
export function moveText(previousFen: string, san: string) {
  const [, side, , , , fullmove] = previousFen.split(' ')
  return side === 'w' ? `${fullmove}. ${san}` : `${fullmove}... ${san}`
}

/** Numbered move text for a line played from {@code fen}. */
export function lineText(fen: string, sans: string[]) {
  const fields = fen.split(' ')
  return lineTextAt({ whiteToMove: fields[1] === 'w', moveNumber: Number(fields[5]) || 1 }, sans)
}

/** The side to move and the move number of a position, as {@link lineTextAt} numbers from them. */
export type Turn = { whiteToMove: boolean; moveNumber: number }

/** The turn after one move is played from {@code fen}. */
export function turnAfterMove(fen: string): Turn {
  const fields = fen.split(' ')
  const whiteToMove = fields[1] === 'w'
  const moveNumber = Number(fields[5]) || 1
  return { whiteToMove: !whiteToMove, moveNumber: whiteToMove ? moveNumber : moveNumber + 1 }
}

/** Numbered move text for a line played from a position with this turn. */
export function lineTextAt(turn: Turn, sans: string[]) {
  let white = turn.whiteToMove
  let number = turn.moveNumber
  const parts: string[] = []
  sans.forEach((san, index) => {
    if (white) parts.push(`${number}. ${san}`)
    else parts.push(index === 0 ? `${number}... ${san}` : san)
    if (!white) number += 1
    white = !white
  })
  return parts.join(' ')
}

/** Hands a session failure to the shell; true when it did. */
export function reportSessionFailure(error: unknown, onSessionFailure: SessionFailure) {
  if (isTrainingRequestError(error) &&
      (error.code === 'not_connected' || error.code === 'session_unavailable')) {
    onSessionFailure(error.code)
    return true
  }
  return false
}
