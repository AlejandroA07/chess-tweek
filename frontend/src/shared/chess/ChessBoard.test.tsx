import { fireEvent, render, screen, waitFor } from '../../test/render'
import { describe, expect, it, vi } from 'vitest'
import { ChessBoard, InteractiveChessBoard } from './ChessBoard'
import styles from './ChessBoard.module.css'

const fen = '4k3/8/8/8/8/8/4r3/4K3 w - - 0 1'

describe('InteractiveChessBoard', () => {
  it('uses the shared square layout for every interactive cell', () => {
    render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled={false}
        solution={null}
        onMove={vi.fn()}
      />,
    )

    const boardGroup = screen.getByRole('group', { name: 'Training position' })
    expect(boardGroup.firstElementChild).toHaveClass(styles.board)
    expect(boardGroup.querySelectorAll(`button.${styles.moveSquare}`)).toHaveLength(64)
    expect(screen.getByRole('button', { name: 'Draw arrow' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e1, white king' })).toHaveClass(styles.square, styles.moveSquare)
  })

  it('replays a played line from the starting move and marks a hint square', () => {
    const puzzleFen = '5rk1/5pb1/B1p4p/2p5/8/5q1P/PQ4P1/R5K1 w - - 0 27'
    const onMove = vi.fn()
    const { rerender } = render(
      <InteractiveChessBoard
        fen={puzzleFen}
        orientation="white"
        label="Puzzle"
        disabled={false}
        solution={null}
        initialLastMove="g3f3"
        hintSquare="b2"
        onMove={onMove}
      />,
    )
    expect(screen.getByRole('button', { name: 'f3, black queen' })).toHaveAttribute('data-last-move', 'to')
    expect(screen.getByRole('button', { name: 'b2, white queen, hint: move this piece' }))
      .toHaveAttribute('data-hint', 'true')

    rerender(
      <InteractiveChessBoard
        fen={puzzleFen}
        orientation="white"
        label="Puzzle"
        disabled={false}
        solution={null}
        line={['b2g7', 'g8g7']}
        initialLastMove="g3f3"
        onMove={onMove}
      />,
    )
    expect(screen.getByRole('button', { name: 'g7, black king' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'b2, empty' })).not.toHaveAttribute('data-hint', 'true')
    expect(screen.getByRole('button', { name: 'g8, empty' })).toHaveAttribute('data-last-move', 'from')
    expect(screen.getByText(/History 3 of 3/)).toBeInTheDocument()
  })

  it('keeps the existing review board read-only', () => {
    const { container } = render(
      <ChessBoard fen={fen} orientation="white" label="Review position" highlight="e2e1" arrow={null} />,
    )

    expect(screen.getByRole('img', { name: 'Review position' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(container.querySelector('[data-square="e2"]')).toHaveAttribute('data-last-move', 'from')
    expect(container.querySelector('[data-square="e1"]')).toHaveAttribute('data-last-move', 'to')
  })

  it('submits the same UCI move by square selection and drag', () => {
    const onMove = vi.fn()
    const { unmount } = render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled={false}
        solution={null}
        onMove={onMove}
      />,
    )

    const king = screen.getByRole('button', { name: 'e1, white king' })
    const rook = screen.getByRole('button', { name: 'e2, black rook' })
    fireEvent.click(king)
    expect(king).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(rook)
    expect(onMove).toHaveBeenLastCalledWith('e1e2')

    unmount()
    render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled={false}
        solution={null}
        onMove={onMove}
      />,
    )
    const draggedKing = screen.getByRole('button', { name: 'e1, white king' })
    const dropTarget = screen.getByRole('button', { name: 'e2, black rook' })
    fireEvent.pointerDown(draggedKing, { button: 0, isPrimary: true, pointerId: 1, clientX: 10, clientY: 10 })
    // Once it moves, the held king follows the pointer and its own square shows it dimmed.
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 10, clientY: 40 })
    expect(screen.getByTestId('dragged-piece')).toHaveStyle({ left: '10px', top: '40px' })
    expect(draggedKing).toHaveAttribute('data-dragging', 'true')
    fireEvent.pointerUp(dropTarget, { button: 0, isPrimary: true, pointerId: 1 })
    expect(onMove).toHaveBeenLastCalledWith('e1e2')
    expect(screen.queryByTestId('dragged-piece')).not.toBeInTheDocument()
  })

  it('drags only the side to move, and a release off the board or on a disabled board plays nothing', () => {
    const onMove = vi.fn()
    const { rerender } = render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled={false}
        solution={null}
        onMove={onMove}
      />,
    )
    const king = screen.getByRole('button', { name: 'e1, white king' })
    const rook = screen.getByRole('button', { name: 'e2, black rook' })

    // The opponent's rook cannot be held.
    fireEvent.pointerDown(rook, { button: 0, isPrimary: true, pointerId: 1 })
    fireEvent.pointerUp(king, { button: 0, isPrimary: true, pointerId: 1 })
    // Let go off the board, the held king goes back and the next release plays nothing.
    fireEvent.pointerDown(king, { button: 0, isPrimary: true, pointerId: 1, clientX: 0, clientY: 0 })
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 0, clientY: 50 })
    fireEvent.pointerUp(document, { button: 0, isPrimary: true, pointerId: 1 })
    expect(screen.queryByTestId('dragged-piece')).not.toBeInTheDocument()
    fireEvent.pointerUp(rook, { button: 0, isPrimary: true, pointerId: 1 })
    expect(onMove).not.toHaveBeenCalled()

    rerender(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled
        solution={null}
        onMove={onMove}
      />,
    )
    fireEvent.pointerDown(king, { button: 0, isPrimary: true, pointerId: 1 })
    fireEvent.pointerUp(rook, { button: 0, isPrimary: true, pointerId: 1 })
    expect(onMove).not.toHaveBeenCalled()
  })

  it('shows the submitted move without drawing an automatic answer arrow', async () => {
    const onMove = vi.fn()
    const { rerender } = render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled={false}
        solution={null}
        onMove={onMove}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'e1, white king' }))
    fireEvent.click(screen.getByRole('button', { name: 'e2, black rook' }))
    expect(await screen.findByRole('button', { name: 'e1, empty' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e2, white king' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e1, empty' })).toHaveAttribute('data-last-move', 'from')
    expect(screen.getByRole('button', { name: 'e2, white king' })).toHaveAttribute('data-last-move', 'to')
    rerender(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled={false}
        solution="e1e2"
        onMove={onMove}
      />,
    )

    expect(screen.getByRole('button', { name: 'e1, empty' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e2, white king' })).toBeInTheDocument()
    expect(screen.queryByTestId('best-move-arrow')).not.toBeInTheDocument()
  })

  it('continues with local moves after the answer and scrolls through board history', () => {
    const onMove = vi.fn()
    render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled={false}
        solution="e1e2"
        onMove={onMove}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'e8, black king' }))
    fireEvent.click(screen.getByRole('button', { name: 'd8, empty' }))
    expect(screen.getByRole('button', { name: 'd8, black king' })).toBeInTheDocument()
    expect(onMove).not.toHaveBeenCalled()

    const board = screen.getByRole('group', { name: 'Training position' }).firstElementChild!
    fireEvent.wheel(board, { deltaY: -100 })
    expect(screen.getByRole('button', { name: 'e8, black king' })).toBeInTheDocument()
    fireEvent.wheel(board, { deltaY: -100 })
    expect(screen.getByRole('button', { name: 'e1, white king' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e2, black rook' })).toBeInTheDocument()
    fireEvent.wheel(board, { deltaY: 100 })
    fireEvent.wheel(board, { deltaY: 100 })
    expect(screen.getByRole('button', { name: 'd8, black king' })).toBeInTheDocument()
  })

  it('steps through the page’s moves with the wheel or a swipe where the page asks for it', () => {
    const onStep = vi.fn()
    const board = (atEnd: boolean) => (
      <InteractiveChessBoard fen={fen} orientation="white" label="Training position" disabled={false} solution={null}
        navigation={{ atStart: false, atEnd, onStep }} wheelSteps onMove={vi.fn()} />
    )
    const { rerender } = render(board(false))
    const frame = screen.getByRole('group', { name: 'Training position' })
    // Not prevented means that the page scrolls as well; fireEvent answers false when it is prevented.
    expect(fireEvent.wheel(frame, { deltaY: -100 })).toBe(false)
    expect(onStep.mock.calls).toEqual([['back']])
    fireEvent.wheel(frame, { deltaX: 100 })
    expect(onStep.mock.calls).toEqual([['back'], ['forward']])
    // A trackpad's small turns add up to one step.
    fireEvent.wheel(frame, { deltaY: 30 })
    expect(onStep).toHaveBeenCalledTimes(2)
    fireEvent.wheel(frame, { deltaY: 30 })
    expect(onStep).toHaveBeenCalledTimes(3)
    // After the last move the page scrolls as usual.
    rerender(board(true))
    expect(fireEvent.wheel(frame, { deltaY: 100 })).toBe(true)
    expect(onStep).toHaveBeenCalledTimes(3)
  })

  it('steps through its moves with the arrow buttons and, once clicked, the arrow keys', () => {
    render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled={false}
        solution="e1e2"
        onMove={vi.fn()}
      />,
    )
    // e1-e2 (the answer) and then ...Kd8: three positions, the last one shown.
    fireEvent.click(screen.getByRole('button', { name: 'e8, black king' }))
    fireEvent.click(screen.getByRole('button', { name: 'd8, empty' }))
    expect(screen.getByRole('button', { name: 'Next move' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Last position' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(screen.getByRole('button', { name: 'e8, black king' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    expect(screen.getByRole('button', { name: 'e1, white king' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous move' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Last position' }))
    expect(screen.getByRole('button', { name: 'd8, black king' })).toBeInTheDocument()

    // A click on the board gives it focus; then the keys step through the same moves.
    const group = screen.getByRole('group', { name: 'Training position' })
    fireEvent.mouseDown(screen.getByRole('button', { name: 'a1, empty' }))
    expect(group).toHaveFocus()
    fireEvent.keyDown(group, { key: 'ArrowLeft' })
    expect(screen.getByRole('button', { name: 'e8, black king' })).toBeInTheDocument()
    fireEvent.keyDown(group, { key: 'Home' })
    expect(screen.getByRole('button', { name: 'e1, white king' })).toBeInTheDocument()
    fireEvent.keyDown(group, { key: 'ArrowRight' })
    expect(screen.getByRole('button', { name: 'e2, white king' })).toBeInTheDocument()
    fireEvent.keyDown(group, { key: 'End' })
    expect(screen.getByRole('button', { name: 'd8, black king' })).toBeInTheDocument()
  })

  it('is one Tab stop, where the arrow keys move between squares', () => {
    const onMove = vi.fn()
    render(
      <InteractiveChessBoard fen={fen} orientation="white" label="Training position" disabled={false} solution={null} onMove={onMove} />,
    )
    const group = screen.getByRole('group', { name: 'Training position' })
    expect(group).toHaveAccessibleDescription(/Arrow keys move between squares/)
    // Only one square is in the Tab order: with no move shown, the bottom-left corner.
    const tabbable = group.querySelectorAll('button[data-square][tabindex="0"]')
    expect(tabbable).toHaveLength(1)
    expect(tabbable[0]).toHaveAccessibleName('a1, empty')
    expect(group).toHaveAttribute('tabindex', '-1')

    const a1 = screen.getByRole('button', { name: 'a1, empty' })
    a1.focus()
    fireEvent.keyDown(a1, { key: 'ArrowUp' })
    expect(screen.getByRole('button', { name: 'a2, empty' })).toHaveFocus()
    // At the edge the focus stays put; the arrow keys do not step through the moves from a square.
    fireEvent.keyDown(screen.getByRole('button', { name: 'a2, empty' }), { key: 'ArrowLeft' })
    expect(screen.getByRole('button', { name: 'a2, empty' })).toHaveFocus()
    for (let file = 0; file < 4; file += 1) fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    const king = screen.getByRole('button', { name: 'e1, white king' })
    expect(king).toHaveFocus()
    // The square the keys reached is the board's Tab stop from now on.
    expect(king).toHaveAttribute('tabindex', '0')
    expect(group.querySelectorAll('button[data-square][tabindex="0"]')).toHaveLength(1)

    // Enter or Space presses the focused square, as a click does: the king, then its target.
    fireEvent.click(king)
    fireEvent.keyDown(king, { key: 'ArrowLeft' })
    const d1 = screen.getByRole('button', { name: 'd1, empty' })
    expect(d1).toHaveFocus()
    fireEvent.click(d1)
    expect(onMove).toHaveBeenCalledWith('e1d1')
  })

  it('moves between squares as they are shown when Black is at the bottom', () => {
    render(
      <InteractiveChessBoard fen={fen} orientation="black" label="Training position" disabled={false} solution={null} onMove={vi.fn()} />,
    )
    const group = screen.getByRole('group', { name: 'Training position' })
    const corner = group.querySelector<HTMLButtonElement>('button[data-square][tabindex="0"]')!
    expect(corner).toHaveAccessibleName('h8, empty')
    corner.focus()
    fireEvent.keyDown(corner, { key: 'ArrowUp' })
    expect(screen.getByRole('button', { name: 'h7, empty' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(screen.getByRole('button', { name: 'g7, empty' })).toHaveFocus()
  })

  it('keeps the focus on the board when a browser focuses a clicked square', () => {
    render(
      <InteractiveChessBoard fen={fen} orientation="white" label="Training position" disabled={false} solution="e1e2" onMove={vi.fn()} />,
    )
    const group = screen.getByRole('group', { name: 'Training position' })
    const square = screen.getByRole('button', { name: 'a1, empty' })
    // Chrome focuses a pressed button after the press; the board takes the focus back.
    fireEvent.mouseDown(square)
    square.focus()
    expect(group).toHaveFocus()
    // So the arrow keys still step through the moves after a click.
    fireEvent.keyDown(group, { key: 'ArrowRight' })
    expect(screen.getByRole('button', { name: 'e2, white king' })).toBeInTheDocument()
  })

  it('hands focus to the board a page draws in its place after a move', () => {
    const board = (key: string, lastMove: string | null) => (
      <InteractiveChessBoard key={key} fen={fen} orientation="white" label="Explorer" disabled={false} solution={null} onMove={vi.fn()} initialLastMove={lastMove} />
    )
    const { rerender, unmount } = render(board('start', null))
    screen.getByRole('button', { name: 'e1, white king' }).focus()
    rerender(board('after', 'e3e2'))
    // The new board's Tab stop, the last move's square, has the focus.
    expect(screen.getByRole('button', { name: /^e2, black rook/ })).toHaveFocus()

    // A board drawn a little later, once the page has loaded the new line, still takes it.
    rerender(<p>Loading the line…</p>)
    rerender(board('loaded', null))
    expect(screen.getByRole('button', { name: 'a1, empty' })).toHaveFocus()
    unmount()
  })

  it('leaves focus that has moved on, or waited too long, where it is', () => {
    // The page keeps one Elsewhere button throughout, with a board above it or none.
    const page = (key: string | null) => <>
      {key !== null && <InteractiveChessBoard key={key} fen={fen} orientation="white" label="Explorer" disabled={false} solution={null} onMove={vi.fn()} />}
      <button type="button">Elsewhere</button>
    </>
    const { rerender } = render(page('first'))
    screen.getByRole('button', { name: 'a1, empty' }).focus()
    rerender(page(null))
    screen.getByRole('button', { name: 'Elsewhere' }).focus()
    rerender(page('second'))
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus()

    vi.useFakeTimers()
    try {
      screen.getByRole('button', { name: 'a1, empty' }).focus()
      rerender(page(null))
      vi.advanceTimersByTime(6_000)
      rerender(page('third'))
      expect(document.body).toHaveFocus()
    } finally {
      vi.useRealTimers()
    }
  })

  it('is itself the Tab stop while its squares are disabled, so the keys still step through the moves', () => {
    render(
      <InteractiveChessBoard fen={fen} orientation="white" label="Training position" disabled solution="e1e2" onMove={vi.fn()} />,
    )
    const group = screen.getByRole('group', { name: 'Training position' })
    expect(group).toHaveAttribute('tabindex', '0')
    expect(group).not.toHaveAccessibleDescription()
    group.focus()
    fireEvent.keyDown(group, { key: 'ArrowRight' })
    expect(screen.getByRole('button', { name: 'e2, white king' })).toBeInTheDocument()
  })

  it('holds keyboard focus while it waits, and gives it back to the square once it takes moves', () => {
    // A board that waits for a reply disables its squares, and a disabled button loses focus: the
    // drive of 2026-12-24 found focus back at the top of the page after a Guided Game move.
    const board = (disabled: boolean) => (
      <InteractiveChessBoard fen={fen} orientation="white" label="Guided Game" disabled={disabled} solution={null} onMove={vi.fn()} />
    )
    const { rerender } = render(board(false))
    const group = screen.getByRole('group', { name: 'Guided Game' })
    const king = screen.getByRole('button', { name: 'e1, white king' })
    king.focus()

    rerender(board(true))
    expect(group).toHaveFocus()

    rerender(board(false))
    expect(screen.getByRole('button', { name: 'e1, white king' })).toHaveFocus()
  })

  it('leaves focus on the board after a click while it waits', () => {
    const board = (disabled: boolean) => (
      <InteractiveChessBoard fen={fen} orientation="white" label="Guided Game" disabled={disabled} solution={null} onMove={vi.fn()} />
    )
    const { rerender } = render(board(false))
    const group = screen.getByRole('group', { name: 'Guided Game' })
    const square = screen.getByRole('button', { name: 'a1, empty' })
    fireEvent.mouseDown(square)
    square.focus()
    expect(group).toHaveFocus()

    rerender(board(true))
    rerender(board(false))
    // A click keeps the arrow keys on the moves, so focus stays on the board.
    expect(group).toHaveFocus()
  })

  it('starts the Tab stop on the last move’s square', () => {
    render(
      <InteractiveChessBoard fen={fen} orientation="white" label="Training position" disabled={false} solution={null} onMove={vi.fn()} initialLastMove="e3e2" />,
    )
    const group = screen.getByRole('group', { name: 'Training position' })
    expect(group.querySelector('button[data-square][tabindex="0"]')).toHaveAccessibleName(/^e2, black rook/)
  })

  it('steps through the page’s own moves when the page keeps them', () => {
    const onStep = vi.fn<(step: string) => void>()
    const { rerender } = render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Explorer"
        disabled={false}
        solution={null}
        onMove={vi.fn()}
        navigation={{ atStart: false, atEnd: false, onStep }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    fireEvent.click(screen.getByRole('button', { name: 'Last position' }))
    fireEvent.keyDown(screen.getByRole('group', { name: 'Explorer' }), { key: 'ArrowRight' })
    expect(onStep.mock.calls.map((call) => call[0])).toEqual(['back', 'end', 'forward'])

    // At the start, back and Home do nothing.
    rerender(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Explorer"
        disabled={false}
        solution={null}
        onMove={vi.fn()}
        navigation={{ atStart: true, atEnd: false, onStep }}
      />,
    )
    expect(screen.getByRole('button', { name: 'First position' })).toBeDisabled()
    fireEvent.keyDown(screen.getByRole('group', { name: 'Explorer' }), { key: 'ArrowLeft' })
    fireEvent.keyDown(screen.getByRole('group', { name: 'Explorer' }), { key: 'Home' })
    expect(onStep).toHaveBeenCalledTimes(3)
  })

  it('rejects illegal king exploration moves after the answer', () => {
    const onMove = vi.fn()
    render(
      <InteractiveChessBoard
        fen="4k3/8/8/8/8/8/P7/K3R3 w - - 0 1"
        orientation="white"
        label="Legal exploration"
        disabled={false}
        solution="a2a3"
        onMove={onMove}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'e8, black king' }))
    fireEvent.click(screen.getByRole('button', { name: 'd6, empty' }))
    expect(screen.getByRole('button', { name: 'e8, black king' })).toBeInTheDocument()
    expect(screen.getByText('That move is not legal in this position')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'e8, black king' }))
    fireEvent.click(screen.getByRole('button', { name: 'e7, empty' }))
    expect(screen.getByRole('button', { name: 'e8, black king' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'e8, black king' }))
    fireEvent.click(screen.getByRole('button', { name: 'd8, empty' }))
    expect(screen.getByRole('button', { name: 'd8, black king' })).toBeInTheDocument()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('rejects blocked exploration moves without consuming the turn', () => {
    render(
      <InteractiveChessBoard
        fen="4k3/8/8/8/K7/8/P3p3/4r3 w - - 0 1"
        orientation="white"
        label="Blocked exploration"
        disabled={false}
        solution="a2a3"
        onMove={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'e1, black rook' }))
    fireEvent.click(screen.getByRole('button', { name: 'e3, empty' }))
    expect(screen.getByRole('button', { name: 'e1, black rook' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'e8, black king' }))
    fireEvent.click(screen.getByRole('button', { name: 'd8, empty' }))
    expect(screen.getByRole('button', { name: 'd8, black king' })).toBeInTheDocument()
  })

  it('preserves castling and en passant state during exploration', () => {
    const { unmount } = render(
      <InteractiveChessBoard
        fen="4k2r/8/8/8/8/8/P7/K7 w k - 0 1"
        orientation="white"
        label="Castling exploration"
        disabled={false}
        solution="a2a3"
        onMove={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'e8, black king' }))
    fireEvent.click(screen.getByRole('button', { name: 'g8, empty' }))
    expect(screen.getByRole('button', { name: 'g8, black king' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'f8, black rook' })).toBeInTheDocument()

    unmount()
    render(
      <InteractiveChessBoard
        fen="4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1"
        orientation="white"
        label="En passant exploration"
        disabled={false}
        solution="e2e4"
        onMove={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'd4, black pawn' }))
    fireEvent.click(screen.getByRole('button', { name: 'e3, empty' }))
    expect(screen.getByRole('button', { name: 'e3, black pawn' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e4, empty' })).toBeInTheDocument()
  })

  it.each(['clicks', 'a drag'])('sends no move from an earlier position where only the last counts, by %s', (how) => {
    const onMove = vi.fn()
    // The queen went from b3 to c4 and the king answered; the server is past the first position.
    render(
      <InteractiveChessBoard fen="8/3k4/KR6/P1B5/8/1q6/8/8 b - - 5 83" orientation="black" label="Puzzle" disabled={false}
        solution={null} line={['b3c4', 'a6a7']} latestOnly onMove={onMove} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    const queen = screen.getByRole('button', { name: 'b3, black queen' })
    if (how === 'clicks') {
      fireEvent.click(queen)
      fireEvent.click(screen.getByRole('button', { name: 'c4, empty' }))
    } else {
      fireEvent.pointerDown(queen, { button: 0, isPrimary: true })
      fireEvent.pointerUp(screen.getByRole('button', { name: 'c4, empty' }), { button: 0, isPrimary: true })
    }
    expect(onMove).not.toHaveBeenCalled()
    expect(screen.getByText(/That was an earlier position/)).toBeInTheDocument()
    // The whole move is dropped: no piece of the present position is left picked up.
    expect(screen.getByRole('button', { name: 'c4, black queen' })).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'c4, black queen' }))
    fireEvent.click(screen.getByRole('button', { name: 'c5, white bishop' }))
    expect(onMove).toHaveBeenCalledExactlyOnceWith('c4c5')
  })

  it('moves optimistically and restores a rejected attempt', async () => {
    let finish: ((accepted: boolean) => void) | undefined
    const onMove = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve }))
    render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled={false}
        solution={null}
        onMove={onMove}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'e1, white king' }))
    fireEvent.click(screen.getByRole('button', { name: 'e2, black rook' }))
    expect(screen.getByRole('button', { name: 'e1, empty' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e2, white king' })).toBeInTheDocument()

    finish?.(false)
    await waitFor(() => expect(screen.getByRole('button', { name: 'e1, white king' })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'e2, black rook' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e1, white king' })).toHaveAttribute('data-last-move', 'none')
    expect(screen.getByRole('button', { name: 'e2, black rook' })).toHaveAttribute('data-last-move', 'none')
  })

  it('stacks right-drag arrows and clears them on the next normal left interaction', () => {
    render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled={false}
        solution={null}
        onMove={vi.fn()}
      />,
    )

    expect(screen.queryByTestId('user-drawn-arrow')).not.toBeInTheDocument()
    fireEvent.mouseDown(screen.getByRole('button', { name: 'e1, white king' }), { button: 2 })
    fireEvent.mouseUp(screen.getByRole('button', { name: 'e2, black rook' }), { button: 2 })

    fireEvent.mouseDown(screen.getByRole('button', { name: 'e1, white king' }), { button: 2 })
    fireEvent.mouseUp(screen.getByRole('button', { name: 'd1, empty' }), { button: 2 })

    expect(screen.getByTestId('user-drawn-arrow').querySelectorAll('line')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'e1, white king' }))
    expect(screen.queryByTestId('user-drawn-arrow')).not.toBeInTheDocument()
  })

  it('accepts chess movement geometry from empty squares and bends knight arrows', () => {
    const knightFen = '4k3/8/8/8/8/8/8/4K3 w - - 0 1'
    render(
      <InteractiveChessBoard
        fen={knightFen}
        orientation="white"
        label="Knight annotations"
        disabled={false}
        solution={null}
        onMove={vi.fn()}
      />,
    )

    fireEvent.mouseDown(screen.getByRole('button', { name: 'b1, empty' }), { button: 2 })
    fireEvent.mouseUp(screen.getByRole('button', { name: 'c4, empty' }), { button: 2 })
    expect(screen.queryByTestId('user-drawn-arrow')).not.toBeInTheDocument()
    expect(screen.getByText('That arrow does not match a chess move')).toBeInTheDocument()

    fireEvent.mouseDown(screen.getByRole('button', { name: 'b1, empty' }), { button: 2 })
    fireEvent.mouseUp(screen.getByRole('button', { name: 'c3, empty' }), { button: 2 })
    const overlay = screen.getByTestId('user-drawn-arrow')
    expect(overlay.querySelectorAll('polyline')).toHaveLength(1)
    expect(overlay.querySelectorAll('line')).toHaveLength(0)
    expect(overlay.querySelector('polyline')?.getAttribute('points')?.trim().split(/\s+/))
      .toHaveLength(3)
  })

  it('allows straight and diagonal annotations through occupied squares', () => {
    render(
      <InteractiveChessBoard
        fen="4k3/8/8/8/8/8/P7/R3K3 w Q - 0 1"
        orientation="white"
        label="Blocked annotation"
        disabled={false}
        solution={null}
        onMove={vi.fn()}
      />,
    )

    fireEvent.mouseDown(screen.getByRole('button', { name: 'a1, white rook' }), { button: 2 })
    fireEvent.mouseUp(screen.getByRole('button', { name: 'a8, empty' }), { button: 2 })
    expect(screen.getByTestId('user-drawn-arrow').querySelectorAll('line')).toHaveLength(1)
  })

  it('offers a keyboard-operable arrow mode without submitting a move', () => {
    const onMove = vi.fn()
    render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Training position"
        disabled={false}
        solution={null}
        onMove={onMove}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Draw arrow' }))
    expect(screen.getByText('Choose the start square')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'e1, white king' }))
    expect(screen.getByText('Choose the end square')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'e2, black rook' }))

    expect(screen.getByTestId('user-drawn-arrow')).toBeInTheDocument()
    expect(screen.getByText('Choose the start square')).toBeInTheDocument()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('asks which piece a promoting pawn becomes and submits an under-promotion', () => {
    const onMove = vi.fn()
    render(
      <InteractiveChessBoard
        fen="3k4/4P3/8/8/8/8/8/4K3 w - - 0 1"
        orientation="white"
        label="Promotion"
        disabled={false}
        solution={null}
        onMove={onMove}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'e7, white pawn' }))
    fireEvent.click(screen.getByRole('button', { name: 'e8, empty' }))
    expect(onMove).not.toHaveBeenCalled()
    const choice = screen.getByRole('group', { name: 'Promote the pawn to' })
    expect(screen.getByRole('button', { name: 'Queen' })).toHaveFocus()
    expect(choice.querySelectorAll('button')).toHaveLength(5)

    fireEvent.click(screen.getByRole('button', { name: 'Knight' }))
    expect(onMove).toHaveBeenLastCalledWith('e7e8n')
    expect(screen.queryByRole('group', { name: 'Promote the pawn to' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e8, white knight' })).toBeInTheDocument()
  })

  it('asks for the piece after a dragged promotion, and Cancel or Escape keeps the pawn', () => {
    const onMove = vi.fn()
    render(
      <InteractiveChessBoard
        fen="4k3/8/8/8/8/8/3p4/K7 b - - 0 1"
        orientation="black"
        label="Promotion"
        disabled={false}
        solution={null}
        onMove={onMove}
      />,
    )

    const dragPawn = () => {
      const pawn = screen.getByRole('button', { name: 'd2, black pawn' })
      const target = screen.getByRole('button', { name: 'd1, empty' })
      fireEvent.pointerDown(pawn, { button: 0, isPrimary: true, pointerId: 1 })
      fireEvent.pointerUp(target, { button: 0, isPrimary: true, pointerId: 1 })
    }

    dragPawn()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('group', { name: 'Promote the pawn to' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'd2, black pawn' })).toBeInTheDocument()

    dragPawn()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Queen' }), { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Promote the pawn to' })).not.toBeInTheDocument()
    expect(onMove).not.toHaveBeenCalled()

    dragPawn()
    fireEvent.click(screen.getByRole('button', { name: 'Rook' }))
    expect(onMove).toHaveBeenLastCalledWith('d2d1r')
  })

  it('does not offer a promotion for an illegal pawn move to the last rank', () => {
    const onMove = vi.fn()
    render(
      <InteractiveChessBoard
        fen="4k3/4P3/8/8/8/8/8/4K3 w - - 0 1"
        orientation="white"
        label="Promotion"
        disabled={false}
        solution={null}
        onMove={onMove}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'e7, white pawn' }))
    fireEvent.click(screen.getByRole('button', { name: 'e8, black king' }))
    expect(screen.queryByRole('group', { name: 'Promote the pawn to' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'e7, white pawn' }))
    fireEvent.click(screen.getByRole('button', { name: 'd8, empty' }))
    expect(screen.queryByRole('group', { name: 'Promote the pawn to' })).not.toBeInTheDocument()
    expect(screen.getByText('That move is not legal in this position')).toBeInTheDocument()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('disables move entry while keeping the position labelled', () => {
    render(
      <InteractiveChessBoard
        fen={fen}
        orientation="white"
        label="Offline training position"
        disabled
        solution="e1e2"
        onMove={vi.fn()}
      />,
    )

    expect(screen.getByRole('group', { name: 'Offline training position' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e1, empty' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'e2, white king' })).toBeDisabled()
    expect(screen.queryByTestId('best-move-arrow')).not.toBeInTheDocument()
  })
})
