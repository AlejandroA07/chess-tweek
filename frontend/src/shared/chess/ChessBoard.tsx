import { useState, type DragEvent, type ReactNode, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type WheelEvent as ReactWheelEvent } from 'react'
import styles from './ChessBoard.module.css'
import { type BoardOrientation, type Piece, type BoardStep, FILES, parsePlacement, squareName, pieceForSquare, NO_MOVES, firstShown, createHistory, isChessMovementVector, applyMove, isLegalMove, squareLabel } from './boardRules'
import { ArrowOverlay } from './BoardArrows'
import { type BoardNavigation, boardStepForKey, BoardSteps } from './boardSteps'
import { PromotionChoice } from './PromotionChoice'

export type { BoardOrientation } from './boardRules'

/**
 * A read-only board drawn with project styles. {@code highlight} marks the from and to squares of
 * the last move; {@code arrow} draws one engine move. The board is described by {@code label}.
 */
export function ChessBoard({
  fen,
  orientation,
  label,
  highlight,
  arrow,
}: {
  fen: string
  orientation: BoardOrientation
  label: string
  highlight: string | null
  arrow: string | null
}) {
  const placement = parsePlacement(fen)
  if (placement === null) {
    return <p className={styles.unreadable} role="alert">This position could not be drawn.</p>
  }
  const ranks = orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]
  const files = orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]

  return (
    <div className={styles.frame} role="img" aria-label={label}>
      <div className={styles.board} aria-hidden="true">
        {ranks.map((rankIndex, row) =>
          files.map((fileIndex, column) => {
            const square = squareName(rankIndex, fileIndex)
            const piece = placement[rankIndex][fileIndex]
            const lastMoveRole = moveSquareRole(highlight, square)
            return (
              <div
                key={square}
                className={styles.square}
                data-shade={(rankIndex + fileIndex) % 2 === 0 ? 'light' : 'dark'}
                data-marked={lastMoveRole !== 'none'}
                data-last-move={lastMoveRole}
                data-square={square}
              >
                {piece && (
                  <span className={styles.piece} data-color={piece.color}>
                    {piece.glyph}{'︎'}
                  </span>
                )}
                {column === 0 && <span className={styles.rankLabel}>{8 - rankIndex}</span>}
                {row === 7 && <span className={styles.fileLabel}>{FILES[fileIndex]}</span>}
              </div>
            )
          }),
        )}
        {arrow !== null && <ArrowOverlay moves={[arrow]} orientation={orientation} />}
      </div>
    </div>
  )
}

/**
 * A move-entry board. Click, keyboard, and drag all produce one UCI move; the server remains
 * responsible for legality and answer validation while accepted moves update the displayed board.
 */
export function InteractiveChessBoard({
  fen,
  orientation,
  label,
  disabled,
  solution,
  onMove,
  line = NO_MOVES,
  initialLastMove = null,
  hintSquare = null,
  arrow = null,
  shownMoves = null,
  navigation = null,
  actions = null,
}: {
  fen: string
  orientation: BoardOrientation
  label: string
  disabled: boolean
  solution: string | null
  onMove: (move: string) => void | boolean | Promise<void | boolean>
  /** Moves already played from {@code fen}, such as accepted Puzzle moves and replies. */
  line?: readonly string[]
  /** The move that produced {@code fen}, highlighted until another move is shown. */
  initialLastMove?: string | null
  /** A square to mark as a hint, described in its accessible name. */
  hintSquare?: string | null
  /** One engine move to draw, such as the better move; the owner's own arrows replace it while shown. */
  arrow?: string | null
  /** How many of {@code line}'s moves to show at first; null shows the whole line. */
  shownMoves?: number | null
  /** The page's own moves to step through; null steps through the board's own history. */
  navigation?: BoardNavigation | null
  /**
   * The page's own buttons beside the step buttons, in place of Draw arrow; right-drag still draws
   * arrows. Null keeps Draw arrow.
   */
  actions?: ReactNode
}) {
  // The inputs that define the shown line; the array itself is a new object on every render.
  const inputKey = [fen, solution ?? '', line.join(' '), initialLastMove ?? '', shownMoves ?? ''].join('|')
  const [history, setHistory] = useState<BoardStep[]>(
    () => createHistory(fen, solution, line, initialLastMove),
  )
  const [historyIndex, setHistoryIndex] = useState(() => firstShown(history.length, shownMoves))
  const [syncedKey, setSyncedKey] = useState(inputKey)
  const [selected, setSelected] = useState<string | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)
  const [arrowStart, setArrowStart] = useState<string | null>(null)
  const [userArrows, setUserArrows] = useState<string[]>([])
  const [annotationMode, setAnnotationMode] = useState(false)
  const [annotationMessage, setAnnotationMessage] = useState<string | null>(null)
  // A pawn move to the last rank, as from and to squares, waiting for the owner to choose a piece.
  const [promotionMove, setPromotionMove] = useState<string | null>(null)

  // Reset during render, and only when the inputs change: a reset in an effect would run after
  // the board is shown and could discard a selection the owner made in the meantime.
  if (syncedKey !== inputKey) {
    const nextHistory = createHistory(fen, solution, line, initialLastMove)
    setSyncedKey(inputKey)
    setHistory(nextHistory)
    setHistoryIndex(firstShown(nextHistory.length, shownMoves))
    setSelected(null)
    setDragged(null)
    setArrowStart(null)
    setUserArrows([])
    setAnnotationMode(false)
    setAnnotationMessage(null)
    setPromotionMove(null)
  }

  const step = history[historyIndex]
  if (step === undefined) {
    return <p className={styles.unreadable} role="alert">This position could not be drawn.</p>
  }
  const { placement, side, lastMove } = step
  const ranks = orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]
  const files = orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]

  const submit = async (move: string) => {
    if (!isLegalMove(step, move)) {
      setAnnotationMessage('That move is not legal in this position')
      return
    }
    const previousHistory = history
    const previousIndex = historyIndex
    const nextHistory = [
      ...history.slice(0, historyIndex + 1),
      applyMove(step, move),
    ]
    setUserArrows([])
    setAnnotationMessage(null)
    setHistory(nextHistory)
    setHistoryIndex(nextHistory.length - 1)
    if (solution !== null) return
    const accepted = await onMove(move)
    if (accepted === false) {
      setHistory(previousHistory)
      setHistoryIndex(previousIndex)
    }
  }

  const addArrow = (from: string, to: string) => {
    if (from === to) return
    if (!isChessMovementVector(from, to)) {
      setAnnotationMessage('That arrow does not match a chess move')
      return
    }
    const move = `${from}${to}`
    setUserArrows((current) => current.includes(move) ? current : [...current, move])
    setAnnotationMessage(null)
  }

  const beginArrow = (square: string) => {
    setArrowStart(square)
    setAnnotationMessage(null)
  }

  const choose = (square: string, piece: Piece | null) => {
    if (disabled) return
    if (annotationMode) {
      if (arrowStart === null) {
        beginArrow(square)
      } else {
        addArrow(arrowStart, square)
        setArrowStart(null)
      }
      return
    }
    setUserArrows([])
    setAnnotationMessage(null)
    if (selected === null) {
      if (piece?.color === side) setSelected(square)
      return
    }
    if (selected === square) {
      setSelected(null)
      return
    }
    if (piece?.color === side) {
      setSelected(square)
      return
    }
    setSelected(null)
    requestMove(selected, square)
  }

  // A pawn reaching the last rank waits for the owner's choice of piece, so an under-promotion
  // such as a knight fork can be played; any other move is submitted at once.
  const requestMove = (from: string, to: string) => {
    const source = pieceForSquare(placement, from)
    if (source?.kind !== 'p' || (!to.endsWith('1') && !to.endsWith('8'))) {
      void submit(`${from}${to}`)
      return
    }
    if (!isLegalMove(step, `${from}${to}q`)) {
      setAnnotationMessage('That move is not legal in this position')
      return
    }
    setAnnotationMessage(null)
    setPromotionMove(`${from}${to}`)
  }

  const promote = (piece: string) => {
    if (promotionMove === null) return
    setPromotionMove(null)
    void submit(`${promotionMove}${piece}`)
  }

  const drop = (event: DragEvent, square: string) => {
    event.preventDefault()
    if (disabled || dragged === null || dragged === square) {
      setDragged(null)
      return
    }
    setDragged(null)
    setSelected(null)
    requestMove(dragged, square)
  }

  const startArrow = (event: ReactMouseEvent, square: string) => {
    if (event.button !== 2) return
    event.preventDefault()
    setSelected(null)
    setAnnotationMode(false)
    beginArrow(square)
  }

  const finishArrow = (event: ReactMouseEvent, square: string) => {
    if (event.button !== 2 || arrowStart === null) return
    event.preventDefault()
    addArrow(arrowStart, square)
    setArrowStart(null)
  }

  const toggleAnnotationMode = () => {
    setAnnotationMode((active) => !active)
    setPromotionMove(null)
    setSelected(null)
    setArrowStart(null)
    setAnnotationMessage(null)
  }

  /** Shows another position of the board's own history; false when there is none there. */
  const showHistory = (nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= history.length || nextIndex === historyIndex) return false
    setHistoryIndex(nextIndex)
    setSelected(null)
    setDragged(null)
    setArrowStart(null)
    setUserArrows([])
    setAnnotationMode(false)
    setAnnotationMessage(null)
    setPromotionMove(null)
    return true
  }

  const scrollHistory = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (event.deltaY === 0) return
    if (showHistory(historyIndex + (event.deltaY > 0 ? 1 : -1))) event.preventDefault()
  }

  const steps: BoardNavigation = navigation ?? {
    atStart: historyIndex === 0,
    atEnd: historyIndex >= history.length - 1,
    onStep: (kind) => {
      showHistory(kind === 'start' ? 0 : kind === 'back' ? historyIndex - 1
        : kind === 'forward' ? historyIndex + 1 : history.length - 1)
    },
  }

  // The arrow keys, Home, and End step through the moves while the board has focus.
  const stepByKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (promotionMove !== null) {
      // While the piece choice is open, Escape cancels it and the step keys do nothing.
      if (event.key === 'Escape') {
        event.preventDefault()
        setPromotionMove(null)
      }
      return
    }
    const kind = boardStepForKey(event.key)
    if (kind === null || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    if ((kind === 'back' || kind === 'start') ? !steps.atStart : !steps.atEnd) steps.onStep(kind)
  }

  // A click on the board gives it focus, even where a browser does not focus a clicked button.
  const focusBoard = (event: ReactMouseEvent<HTMLDivElement>) => {
    const frame = event.currentTarget
    if (!frame.contains(document.activeElement)) frame.focus({ preventScroll: true })
  }

  return (
    <div
      className={styles.frame}
      role="group"
      aria-label={label}
      tabIndex={0}
      onKeyDown={stepByKey}
      onMouseDown={focusBoard}
    >
      <div
        className={styles.board}
        onContextMenu={(event) => event.preventDefault()}
        onWheel={scrollHistory}
      >
        {ranks.map((rankIndex, row) =>
          files.map((fileIndex, column) => {
            const square = squareName(rankIndex, fileIndex)
            const piece = placement[rankIndex][fileIndex]
            const lastMoveRole = moveSquareRole(lastMove, square)
            return (
              <button
                key={square}
                className={`${styles.square} ${styles.moveSquare}`}
                type="button"
                data-shade={(rankIndex + fileIndex) % 2 === 0 ? 'light' : 'dark'}
                data-marked={lastMoveRole !== 'none'}
                data-last-move={lastMoveRole}
                data-selected={selected === square || (annotationMode && arrowStart === square)}
                data-hint={hintSquare === square}
                disabled={disabled}
                aria-pressed={selected === square || (annotationMode && arrowStart === square)}
                aria-label={hintSquare === square
                  ? `${squareLabel(square, piece)}, hint: move this piece`
                  : squareLabel(square, piece)}
                onClick={() => choose(square, piece)}
                onMouseDown={(event) => startArrow(event, square)}
                onMouseUp={(event) => finishArrow(event, square)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => drop(event, square)}
              >
                {piece && (
                  <span
                    className={styles.piece}
                    data-color={piece.color}
                    draggable={!disabled && piece.color === side}
                    onDragStart={() => {
                      setUserArrows([])
                      setDragged(square)
                    }}
                    onDragEnd={() => setDragged(null)}
                  >
                    {piece.glyph}{'︎'}
                  </span>
                )}
                {column === 0 && <span className={styles.rankLabel}>{8 - rankIndex}</span>}
                {row === 7 && <span className={styles.fileLabel}>{FILES[fileIndex]}</span>}
              </button>
            )
          }),
        )}
        {userArrows.length > 0 && (
          <ArrowOverlay
            moves={userArrows}
            orientation={orientation}
            testId="user-drawn-arrow"
          />
        )}
        {userArrows.length === 0 && arrow !== null && historyIndex === 0 && (
          <ArrowOverlay moves={[arrow]} orientation={orientation} />
        )}
        {promotionMove !== null && (
          <PromotionChoice
            side={side}
            disabled={disabled}
            onChoose={promote}
            onCancel={() => setPromotionMove(null)}
          />
        )}
      </div>
      <div className={styles.annotationControls}>
        <BoardSteps navigation={steps} />
        {actions ?? (
          <button
            className={styles.annotationToggle}
            type="button"
            aria-pressed={annotationMode}
            disabled={disabled}
            onClick={toggleAnnotationMode}
          >
            Draw arrow
          </button>
        )}
        <span className={styles.annotationStatus} aria-live="polite">
          {annotationMessage ?? (annotationMode
            ? arrowStart === null ? 'Choose the start square' : 'Choose the end square'
            : `Right-drag shortcut · History ${historyIndex + 1} of ${history.length}`)}
        </span>
      </div>
    </div>
  )
}

function moveSquareRole(move: string | null, square: string): 'from' | 'to' | 'none' {
  if (move === null) return 'none'
  if (move.slice(0, 2) === square) return 'from'
  if (move.slice(2, 4) === square) return 'to'
  return 'none'
}
