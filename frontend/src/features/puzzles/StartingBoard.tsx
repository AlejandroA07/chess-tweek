import { ChessBoard } from '../../shared/chess/ChessBoard'
import { START_FEN } from '../openings/explorerRoutes'

/** What stands on the board before the first puzzle, to look at only. */
export function StartingBoard() {
  return <ChessBoard fen={START_FEN} orientation="white" label="The starting position" highlight={null} arrow={null} />
}
