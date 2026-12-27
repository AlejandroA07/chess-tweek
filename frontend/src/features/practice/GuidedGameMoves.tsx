// The moves of a Guided Game beside the board, with Stockfish's comment under them.
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { plyNumber } from './guidedGameText'
import styles from './ThinkingPractice.module.css'

/** One row of the list: a move number with White's move and Black's, each as its index in the game. */
type Row = { number: string; white: number | null; black: number | null }

function moveRows(count: number, startFen: string): Row[] {
  const rows: Row[] = []
  for (let index = 0; index < count; index += 1) {
    const label = plyNumber(index, startFen)
    if (label.includes('.')) rows.push({ number: label.trim(), white: index, black: null })
    // Black moves first where the game starts on Black's turn.
    else if (rows.length === 0) rows.push({ number: label.trim().replace('…', '.'), white: null, black: index })
    else rows[rows.length - 1].black = index
  }
  return rows
}

/**
 * The moves in two columns, White's and Black's, each one a button that shows its position; under
 * them, what there is to say about the move on the board. The box keeps its height: the moves
 * scroll inside it and follow the board, and so does a long comment (owner request, 2026-12-27).
 */
export function GuidedGameMoves({ startFen, moves, shown, onShow, children }: {
  startFen: string
  moves: readonly { san: string }[]
  /** How many moves have been played in the position on the board. */
  shown: number
  onShow: (shown: number) => void
  /** The comment under the moves. */
  children: ReactNode
}) {
  const rows = moveRows(moves.length, startFen)
  const listRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const list = listRef.current
    if (list === null) return
    // Only the list scrolls, never the page.
    const follow = () => {
      const current = list.querySelector<HTMLElement>('[aria-current]')
      const top = current?.offsetTop ?? 0
      const bottom = top + (current?.offsetHeight ?? 0)
      if (top < list.scrollTop) list.scrollTop = top
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
    }
    follow()
    // The list gets shorter when a comment comes under it.
    const resized = new ResizeObserver(follow)
    resized.observe(list)
    return () => resized.disconnect()
  }, [shown, moves.length])
  const cell = (index: number | null) => index === null ? <span className={styles.move}>…</span> : (
    <button
      className={`${styles.moveCell} ${styles.move}`}
      type="button"
      aria-label={`Show ${plyNumber(index, startFen)}${moves[index].san}`}
      data-later={index >= shown}
      aria-current={shown === index + 1 ? 'step' : undefined}
      onClick={() => onShow(index + 1)}
    >
      {moves[index].san}
    </button>
  )
  return (
    <section className={`${styles.panel} ${styles.compact} ${styles.movesBox}`} aria-labelledby="moves-title">
      <h3 id="moves-title" className={styles.visuallyHidden}>Moves</h3>
      {moves.length > 0 && (
        <div className={styles.moveList} ref={listRef} style={{ '--rows': rows.length } as CSSProperties}>
          <ol>
            {rows.map((row) => (
              <li key={row.number}>
                <span className={styles.moveNumber}>{row.number}</span>
                {cell(row.white)}
                {row.black !== null && cell(row.black)}
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className={styles.moveComment}>{children}</div>
    </section>
  )
}
