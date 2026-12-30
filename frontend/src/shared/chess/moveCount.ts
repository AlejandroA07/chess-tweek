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

/**
 * "1. " before White's ply, "1… " before Black's, counting {@code ply} from {@code startFen}, whose
 * side to move and move number say where the game began.
 */
export function plyNumber(ply: number, startFen?: string) {
  const [, side, , , , full] = (startFen ?? '').split(' ')
  const fullmove = Number(full)
  const offset = (Number.isSafeInteger(fullmove) && fullmove >= 1 ? (fullmove - 1) * 2 : 0) + (side === 'b' ? 1 : 0)
  const absolute = ply + offset
  const number = Math.floor(absolute / 2) + 1
  return absolute % 2 === 0 ? `${number}. ` : `${number}… `
}
