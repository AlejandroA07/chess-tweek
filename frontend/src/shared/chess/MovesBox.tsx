// The moves beside a board, with the opening's name over them and, where a page has one, a comment
// under the move on the board. Every board with moves to list can use it. Moved from the Explorer.
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { plyNumber } from './moveCount'
import styles from './MovesBox.module.css'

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
 * The moves in two columns, White's and Black's, each one a button that shows its position, and
 * right under the move on the board, what there is to say about it. The page sets the box's height
 * with `--moves-box-height`, so it stays the same however many moves there are; the moves and the comment scroll in it together and follow the board
 * (owner requests, 2026-12-27).
 */
export function MovesBox({ startFen, title, opening, moves, shown, onShow, children }: {
  startFen: string
  /** Shown in place of the opening's name, for moves that are not the owner's game. */
  title?: string
  /** The last named opening on the way to the position on the board, or null before one. */
  opening: { eco: string; name: string } | null
  moves: readonly { san: string }[]
  /** How many moves have been played in the position on the board. */
  shown: number
  onShow: (shown: number) => void
  /** The comment under the move on the board. */
  children?: ReactNode
}) {
  const rows = moveRows(moves.length, startFen)
  const listRef = useRef<HTMLDivElement>(null)
  const commentRef = useRef<HTMLLIElement>(null)
  useLayoutEffect(() => {
    const list = listRef.current
    const comment = commentRef.current
    if (list === null) return
    // Only the box scrolls, never the page: to the end of the comment, but never past its move.
    const follow = () => {
      const current = list.querySelector<HTMLElement>('[aria-current]')
      const top = current?.offsetTop ?? 0
      const last = comment ?? current
      const bottom = last === null ? 0 : last.offsetTop + last.offsetHeight
      if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
      if (top < list.scrollTop) list.scrollTop = top
    }
    follow()
    // The comment gets longer when the verdict comes.
    const resized = new ResizeObserver(follow)
    resized.observe(list)
    if (comment !== null) resized.observe(comment)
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
  const items = rows.map((row) => (
    <li key={row.number} className={styles.moveRow}>
      <span className={styles.moveNumber}>{row.number}</span>
      {cell(row.white)}
      {row.black !== null && cell(row.black)}
    </li>
  ))
  // The row of the move on the board; the comment goes after it, or first at the starting position.
  const at = rows.findIndex((row) => row.white === shown - 1 || row.black === shown - 1)
  // With a key of its own the comment moves along the list as one element, so what changes in it is
  // read out.
  if (children !== undefined) items.splice(at + 1, 0, <li key="comment" ref={commentRef} className={styles.moveComment}>{children}</li>)
  return (
    <section className={styles.movesBox} aria-labelledby="moves-title">
      <h3 id="moves-title" className={styles.title}>Moves</h3>
      <p className={styles.openingName}>
        {title !== undefined ? title : opening !== null ? <><span>{opening.eco}</span> {opening.name}</>
          : shown === 0 ? 'Starting position' : 'No named opening'}
      </p>
      <div className={styles.moveList} ref={listRef}>
        <ol>{items}</ol>
      </div>
    </section>
  )
}
