// How many moves a line or game has, counted as chess players count them (docs/specs/move-counts.md).

/**
 * The moves in {@code plies} half-moves: a move is one turn for each side, so 1. e4 e5 2. Nf3 is
 * 2 moves. "1 move", "2 moves".
 */
export function movesText(plies: number) {
  const moves = Math.ceil(plies / 2)
  return moves === 1 ? '1 move' : `${moves} moves`
}

/**
 * The move that reached {@code fenAfter}, by its number: "2. Bf4" for White's, "2… Nf6" for
 * Black's. The position after it says whose it was: Black to move means White just played.
 */
export function lastMoveText(fenAfter: string, san: string) {
  const fields = fenAfter.split(' ')
  const number = Number(fields[5]) || 1
  return fields[1] === 'b' ? `${number}. ${san}` : `${Math.max(1, number - 1)}… ${san}`
}
