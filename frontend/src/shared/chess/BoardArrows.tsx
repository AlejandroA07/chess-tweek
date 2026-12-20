// The arrows drawn over a board. Moved from ChessBoard.tsx.
import { useId } from 'react'
import styles from './ChessBoard.module.css'
import { type BoardOrientation, FILES, isKnightVector } from './boardRules'

export type Point = { x: number; y: number }

export type ArrowGeometry =
  | { kind: 'knight'; move: string; points: Point[] }
  | { kind: 'straight'; move: string; start: Point; end: Point }

/** Board coordinates (0–7, top-left origin) of a square for the given orientation. */
export function screenPosition(square: string, orientation: BoardOrientation) {
  const file = FILES.indexOf(square[0])
  const rank = Number(square[1]) - 1
  return orientation === 'white' ? { x: file, y: 7 - rank } : { x: 7 - file, y: rank }
}

export function ArrowOverlay({
  moves,
  orientation,
  testId = 'best-move-arrow',
}: {
  moves: string[]
  orientation: BoardOrientation
  testId?: string
}) {
  const reactId = useId()
  const markerId = `board-arrow-head-${reactId.replace(/:/g, '')}`
  const arrows = moves.reduce<ArrowGeometry[]>((current, move) => {
    const from = screenPosition(move.slice(0, 2), orientation)
    const to = screenPosition(move.slice(2, 4), orientation)
    const start = { x: from.x + 0.5, y: from.y + 0.5 }
    const destination = { x: to.x + 0.5, y: to.y + 0.5 }
    const dx = destination.x - start.x
    const dy = destination.y - start.y
    const length = Math.hypot(dx, dy)
    if (length === 0) return current
    if (isKnightVector(dx, dy)) {
      const corner = Math.abs(dx) > Math.abs(dy)
        ? { x: destination.x, y: start.y }
        : { x: start.x, y: destination.y }
      const finalDx = destination.x - corner.x
      const finalDy = destination.y - corner.y
      const finalLength = Math.hypot(finalDx, finalDy)
      const shorten = 0.3 / finalLength
      current.push({
        kind: 'knight',
        move,
        points: [
          start,
          corner,
          { x: destination.x - finalDx * shorten, y: destination.y - finalDy * shorten },
        ],
      })
      return current
    }
    // Stop short of the destination centre so the head sits inside the square.
    const shorten = 0.3 / length
    current.push({
      kind: 'straight',
      move,
      start,
      end: { x: destination.x - dx * shorten, y: destination.y - dy * shorten },
    })
    return current
  }, [])
  if (arrows.length === 0) return null
  return (
    <svg className={styles.arrow} viewBox="0 0 8 8" data-testid={testId}>
      <defs>
        <marker id={markerId} viewBox="0 0 4 4" refX="2" refY="2" markerWidth="3" markerHeight="3" orient="auto">
          <path d="M0 0 4 2 0 4z" />
        </marker>
      </defs>
      {arrows.map((arrow) => arrow.kind === 'knight'
        ? (
            <polyline
              key={arrow.move}
              points={arrow.points.map(({ x, y }) => `${x},${y}`).join(' ')}
              markerEnd={`url(#${markerId})`}
            />
          )
        : (
            <line
              key={arrow.move}
              x1={arrow.start.x}
              y1={arrow.start.y}
              x2={arrow.end.x}
              y2={arrow.end.y}
              markerEnd={`url(#${markerId})`}
            />
          ))}
    </svg>
  )
}
