import type { ReactNode } from 'react'
import panelStyles from '../../shared/ui/Panel.module.css'
import { moveLabel } from './studyText'
import styles from './Openings.module.css'
import own from './Repertoires.module.css'
import type { Line } from './openingExplorer'

/** Beside the board: the opening its moves reach, the variation, and the first `moves` moves of the line. */
export function OpeningInfo({ line, moves, children }: { line: Line | null; moves: number; children?: ReactNode }) {
  const opening = moves === 0 ? null : line?.opening ?? null
  // The bundled opening table writes "Caro-Kann Defense: Advance Variation, Short Variation".
  const split = opening === null ? -1 : opening.indexOf(': ')
  const name = opening === null ? (moves === 0 ? 'Starting position' : 'Opening') : split === -1 ? opening : opening.slice(0, split)
  return <section className={`${panelStyles.panel} ${own.info}`} aria-label="Opening on the board">
    <h2>{name}</h2>
    {split !== -1 && opening !== null && <p>{opening.slice(split + 2)}</p>}
    {moves > 0 && line !== null && <p className={`${styles.technical} ${own.gameMoves}`}>
      {line.moves.slice(0, moves).map((move, index) => moveLabel(index, move.san, true)).join(' ')}
    </p>}
    {children}
  </section>
}
