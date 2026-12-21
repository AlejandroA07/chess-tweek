import styles from './NeedsPiece.module.css'
import { SETTINGS } from './settingsRoute'
import { Link } from 'react-router'
import { routePath } from './routePath'

/** Something outside the app that a feature needs (docs/specs/platform-upgrade.md, Part 2.5). */
export type Piece = 'lichess' | 'chesscom' | 'stockfish' | 'puzzles'

const PIECES: Record<Piece, { name: string; action: string }> = {
  lichess: { name: 'Lichess', action: 'Connect it' },
  chesscom: { name: 'Chess.com', action: 'Add your username' },
  stockfish: { name: 'Stockfish', action: 'Set it up' },
  puzzles: { name: 'the Puzzle download', action: 'Download it' },
}

/**
 * The one line shown in place of a feature whose piece is missing, such as "Needs Lichess.
 * Connect it in Settings." (owner decision 22). Where the rest of the section still works, `feature`
 * names the part that needs the piece. On Settings itself the piece's section is on the same
 * page, so the line says "above" instead of linking to it.
 */
export function NeedsPiece({ piece, feature, onSettings = false }: {
  piece: Piece
  feature?: string
  onSettings?: boolean
}) {
  const { name, action } = PIECES[piece]
  return (
    <p className={styles.needs}>
      {feature === undefined ? 'Needs' : `${feature} needs`} {name}. {action}{' '}
      {onSettings ? 'above' : <>in <Link to={routePath(SETTINGS)}>Settings</Link></>}.
    </p>
  )
}
