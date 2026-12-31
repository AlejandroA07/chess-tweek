import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { createPortal } from 'react-dom'
import styles from './ChessBoard.module.css'
import { type BoardOrientation, type Piece, type BoardStep, FILES, parsePlacement, squareName, pieceForSquare, NO_MOVES, firstShown, createHistory, isChessMovementVector, applyMove, isLegalMove, squareLabel } from './boardRules'
import { ArrowOverlay } from './BoardArrows'
import { type BoardNavigation, boardStepForKey, BoardSteps } from './boardSteps'
import { PromotionChoice } from './PromotionChoice'

export type { BoardOrientation } from './boardRules'

/**
 * A read-only board drawn with project styles. {@code highlight} marks the from and to squares of
 * the last move; {@code arrow} draws one engine move. {@code pointers} are more arrows, as from and
 * to squares, and {@code spots} are squares to ring. The board is described by {@code label}.
 */
export function ChessBoard({
  fen,
  orientation,
  label,
  highlight,
  arrow,
  pointers = NO_MOVES,
  spots = NO_MOVES,
}: {
  fen: string
  orientation: BoardOrientation
  label: string
  highlight: string | null
  arrow: string | null
  pointers?: readonly string[]
  spots?: readonly string[]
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
                data-spot={spots.includes(square) || undefined}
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
        {pointers.length > 0 && <ArrowOverlay moves={[...pointers]} orientation={orientation} testId="pointer-arrow" />}
      </div>
    </div>
  )
}

/** Where a board that just went had focus, and when, for the board drawn in its place (see below). */
let handedFocus: { target: 'frame' | 'square'; at: number } | null = null
/** How long a board's focus waits for the next board: about as long as a line takes to load. */
const HANDOVER_MS = 5_000

/** The arrow keys' moves between squares on screen, as rows and columns. */
const SQUARE_KEYS: Record<string, readonly [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
}

/** How far, in pixels, a pressed piece must travel before it follows the pointer as a drag. */
const DRAG_START_DISTANCE = 4

/** How far the wheel or a swipe turns, in pixels, for one step through the page's moves. */
const WHEEL_STEP = 50

/** A piece held down for a drag: where it was pressed, its size, and once it moves, where the pointer is. */
type DragHold = { square: string; startX: number; startY: number; size: number; point: { x: number; y: number } | null }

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
  plain = false,
  controlsHost,
  wheelSteps = false,
  latestOnly = false,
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
  /** Only the board and {@code actions}: no step buttons, and no line about arrows and history. */
  plain?: boolean
  /**
   * Where the page shows the step buttons and {@code actions}; null while that element is not
   * there yet. Without it they sit under the board. They work the same in either place.
   */
  controlsHost?: HTMLElement | null
  /** The wheel or a swipe over the board steps through {@code navigation}: down or right is forward. */
  wheelSteps?: boolean
  /**
   * Moves count only from the last position of the board's own history, as when the server checks
   * them. A move tried on an earlier one is not sent: the board goes back to the last position.
   */
  latestOnly?: boolean
}) {
  // The inputs that define the shown line; the array itself is a new object on every render.
  const inputKey = [fen, solution ?? '', line.join(' '), initialLastMove ?? '', shownMoves ?? ''].join('|')
  const [history, setHistory] = useState<BoardStep[]>(
    () => createHistory(fen, solution, line, initialLastMove),
  )
  const [historyIndex, setHistoryIndex] = useState(() => firstShown(history.length, shownMoves))
  const [syncedKey, setSyncedKey] = useState(inputKey)
  // Tab brought the focus to the board itself, not to a square.
  const [tabbed, setTabbed] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  // A piece pressed for a drag. Drags use pointer events: a browser never starts its own
  // drag-and-drop from inside a button, which every square is.
  const [dragged, setDragged] = useState<DragHold | null>(null)
  const [arrowStart, setArrowStart] = useState<string | null>(null)
  const [userArrows, setUserArrows] = useState<string[]>([])
  const [annotationMode, setAnnotationMode] = useState(false)
  const [annotationMessage, setAnnotationMessage] = useState<string | null>(null)
  // A pawn move to the last rank, as from and to squares, waiting for the owner to choose a piece.
  const [promotionMove, setPromotionMove] = useState<string | null>(null)
  // The square the arrow keys last moved to: with the squares one Tab stop, it is where Tab returns.
  const [cursor, setCursor] = useState<string | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  // Set by a mouse press, so a clicked square hands focus to the board and the arrow keys step.
  const pressed = useRef(false)
  // Whether a square has keyboard focus, and whether the board holds it while its squares are
  // disabled: a disabled button loses focus, which would send it back to the top of the page.
  const onSquare = useRef(false)
  const held = useRef(false)

  // Listened to directly, as React's own wheel events cannot keep the page from scrolling too. At
  // the first or last move the page scrolls as usual.
  const turned = useRef(0)
  const stepByWheel = useEffectEvent((event: WheelEvent) => {
    if (navigation === null || event.ctrlKey) return
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
    if (delta === 0 || (delta > 0 ? navigation.atEnd : navigation.atStart)) {
      turned.current = 0
      return
    }
    event.preventDefault()
    // A trackpad sends many small turns; a wheel sends one large one for each notch.
    turned.current = Math.sign(turned.current) === Math.sign(delta) ? turned.current + delta : delta
    if (Math.abs(turned.current) < WHEEL_STEP) return
    turned.current = 0
    navigation.onStep(delta > 0 ? 'forward' : 'back')
  })
  useEffect(() => {
    const frame = frameRef.current
    if (!wheelSteps || frame === null) return
    const listen = (event: WheelEvent) => stepByWheel(event)
    frame.addEventListener('wheel', listen, { passive: false })
    return () => frame.removeEventListener('wheel', listen)
  }, [wheelSteps])

  // A page may draw a new board for each move, as the Explorer does once the new line has
  // loaded. A board that goes while it has focus hands it to the next board drawn soon after,
  // if nothing else has taken focus meanwhile, so a move made by keyboard does not send focus
  // back to the top of the page.
  useLayoutEffect(() => {
    const frame = frameRef.current
    const handed = handedFocus
    handedFocus = null
    const unclaimed = document.activeElement === null || document.activeElement === document.body
    if (frame !== null && handed !== null && unclaimed && Date.now() - handed.at <= HANDOVER_MS) {
      if (handed.target === 'square') frame.querySelector<HTMLButtonElement>('button[data-square][tabindex="0"]')?.focus({ preventScroll: true })
      else frame.focus({ preventScroll: true })
    }
    return () => {
      if (frame === null || !frame.contains(document.activeElement)) return
      handedFocus = { target: document.activeElement === frame && !held.current ? 'frame' : 'square', at: Date.now() }
    }
  }, [])

  // While the board waits, as for a reply, it holds a square's keyboard focus itself, and gives
  // it back to its Tab stop once the squares take moves again (docs/specs/accessibility.md).
  useLayoutEffect(() => {
    const frame = frameRef.current
    if (frame === null) return
    const active = document.activeElement
    if (disabled && onSquare.current && (active === null || active === document.body || frame.contains(active))) {
      held.current = true
      frame.focus({ preventScroll: true })
    } else if (!disabled && held.current) {
      held.current = false
      if (document.activeElement === frame) {
        frame.querySelector<HTMLButtonElement>('button[data-square][tabindex="0"]')?.focus({ preventScroll: true })
      }
    }
  }, [disabled])

  // While a piece is held, the pointer's moves anywhere carry it, and a release or cancel anywhere
  // ends the hold; a release over a square was already handled by that square.
  const holding = dragged !== null
  useEffect(() => {
    if (!holding) return
    const follow = (event: PointerEvent) => {
      setDragged((current) => {
        if (current === null) return null
        const moved = Math.hypot(event.clientX - current.startX, event.clientY - current.startY)
        if (current.point === null && moved < DRAG_START_DISTANCE) return current
        return { ...current, point: { x: event.clientX, y: event.clientY } }
      })
    }
    const end = () => setDragged(null)
    document.addEventListener('pointermove', follow)
    document.addEventListener('pointerup', end)
    document.addEventListener('pointercancel', end)
    window.addEventListener('blur', end)
    return () => {
      document.removeEventListener('pointermove', follow)
      document.removeEventListener('pointerup', end)
      document.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', end)
    }
  }, [holding])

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
  // The held piece once it follows the pointer: its square and where to draw it.
  const draggedPoint = dragged === null ? null : dragged.point
  const draggingSquare = dragged !== null && draggedPoint !== null ? dragged.square : null
  const draggedPiece = draggingSquare === null ? null : pieceForSquare(placement, draggingSquare)
  const ranks = orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]
  const files = orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]
  // The one square in the Tab order (docs/specs/accessibility.md): where the arrow keys left off,
  // else the chosen piece, else the last move's square, else the shown board's bottom-left corner.
  const tabSquare = cursor ?? selected ?? (lastMove === null ? null : lastMove.slice(2, 4))
    ?? squareName(ranks[7], files[0])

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
    if (!annotationMode && returnToLatest()) return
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

  /** Shows the last position when moves count only there; false when it is shown already. */
  const returnToLatest = () => {
    if (!latestOnly || !showHistory(history.length - 1)) return false
    setAnnotationMessage('That was an earlier position. This is the present one; play your move here.')
    return true
  }

  // A pawn reaching the last rank waits for the owner's choice of piece, so an under-promotion
  // such as a knight fork can be played; any other move is submitted at once.
  const requestMove = (from: string, to: string) => {
    if (returnToLatest()) return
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

  // Pressing one's own piece holds it; it follows the pointer once moved a few pixels.
  const holdPiece = (event: ReactPointerEvent<HTMLButtonElement>, square: string, piece: Piece | null) => {
    if (event.button !== 0 || !event.isPrimary || disabled || annotationMode || piece?.color !== side) return
    // Only a touch press captures the pointer to its square; release it so the release lands on the target.
    if (event.pointerType === 'touch') event.currentTarget.releasePointerCapture(event.pointerId)
    const size = event.currentTarget.getBoundingClientRect().width
    setDragged({ square, startX: event.clientX, startY: event.clientY, size, point: null })
  }

  // Releasing a held piece over another square plays the move; over its own square, the click
  // that follows picks the piece instead, as a click would.
  const releaseOn = (event: ReactPointerEvent<HTMLButtonElement>, square: string) => {
    if (event.button !== 0 || dragged === null) return
    const from = dragged.square
    setDragged(null)
    if (disabled || from === square) return
    setSelected(null)
    setUserArrows([])
    requestMove(from, square)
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
    if (wheelSteps || event.deltaY === 0) return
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

  // From a square, the arrow keys move to the next square on screen, whatever the orientation.
  const moveFromSquare = (event: ReactKeyboardEvent<HTMLDivElement>, square: string) => {
    const offset = SQUARE_KEYS[event.key]
    if (offset === undefined || event.altKey || event.ctrlKey || event.metaKey) return false
    event.preventDefault()
    const row = ranks.indexOf(8 - Number(square[1])) + offset[0]
    const column = files.indexOf(FILES.indexOf(square[0])) + offset[1]
    if (row < 0 || row > 7 || column < 0 || column > 7) return true
    const next = squareName(ranks[row], files[column])
    setCursor(next)
    frameRef.current?.querySelector<HTMLButtonElement>(`[data-square="${next}"]`)?.focus()
    return true
  }

  // The arrow keys move between squares while a square has focus. On the board itself, as after
  // a click, the arrow keys, Home, and End step through the moves.
  const stepByKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const square = event.target instanceof HTMLElement ? event.target.dataset.square : undefined
    if (square !== undefined && promotionMove === null && moveFromSquare(event, square)) return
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

  // A click on the board gives the board focus, even where a browser would focus the clicked
  // square instead, so the arrow keys step through the moves after a click.
  const focusBoard = (event: ReactMouseEvent<HTMLDivElement>) => {
    const frame = event.currentTarget
    pressed.current = true
    window.setTimeout(() => {
      pressed.current = false
    }, 0)
    if (document.activeElement !== frame) frame.focus({ preventScroll: true })
  }

  // A square focused by a mouse press hands focus back to the board; one reached by keyboard keeps it.
  const squareFocused = (event: ReactFocusEvent<HTMLDivElement>) => {
    const square = event.target instanceof HTMLElement ? event.target.dataset.square : undefined
    if (square === undefined) {
      // Focus moved elsewhere in the board, such as a step button, by the owner and not by a wait.
      if (event.target !== event.currentTarget || !held.current) onSquare.current = false
      return
    }
    if (pressed.current) {
      onSquare.current = false
      event.currentTarget.focus({ preventScroll: true })
      return
    }
    onSquare.current = true
    setCursor(square)
  }

  // Leaving the board ends a square's focus, unless the square lost it by being disabled.
  const squareBlurred = (event: ReactFocusEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) setTabbed(false)
    const left = event.target instanceof HTMLButtonElement && event.target.disabled
    const next = event.relatedTarget
    if (!left && (next === null || !event.currentTarget.contains(next))) onSquare.current = false
  }

  const controls = (
    <div className={styles.annotationControls} data-detached={controlsHost !== undefined}>
      {!plain && <BoardSteps navigation={steps} />}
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
      <span className={styles.annotationStatus} data-message={annotationMessage !== null} aria-live="polite">
        {annotationMessage ?? (annotationMode
          ? arrowStart === null ? 'Choose the start square' : 'Choose the end square'
          : plain ? null : `Right-drag shortcut · History ${historyIndex + 1} of ${history.length}`)}
      </span>
    </div>
  )

  return (
    <div
      ref={frameRef}
      className={styles.frame}
      role="group"
      aria-label={label}
      // An attribute, so that no copied text holds these words (owner request, 2026-12-30).
      aria-description={disabled ? undefined
        : 'Arrow keys move between squares. Enter or Space picks a piece, then the square to move it to.'}
      // While its squares are disabled, Tab reaches the board itself, to step through the moves.
      tabIndex={disabled ? 0 : -1}
      onKeyDown={stepByKey}
      onMouseDown={focusBoard}
      onFocus={squareFocused}
      onBlur={squareBlurred}
      data-tabbed={tabbed}
      onKeyUp={(event) => {
        if (event.key === 'Tab') setTabbed(event.target === event.currentTarget)
      }}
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
                data-dragging={draggingSquare === square}
                disabled={disabled}
                data-square={square}
                tabIndex={square === tabSquare ? 0 : -1}
                aria-pressed={selected === square || (annotationMode && arrowStart === square)}
                aria-label={hintSquare === square
                  ? `${squareLabel(square, piece)}, hint: move this piece`
                  : squareLabel(square, piece)}
                onClick={() => choose(square, piece)}
                onMouseDown={(event) => startArrow(event, square)}
                onMouseUp={(event) => finishArrow(event, square)}
                onPointerDown={(event) => holdPiece(event, square, piece)}
                onPointerUp={(event) => releaseOn(event, square)}
              >
                {piece && (
                  <span className={styles.piece} data-color={piece.color}>
                    {piece.glyph}{'︎'}
                  </span>
                )}
                {column === 0 && <span className={styles.rankLabel}>{8 - rankIndex}</span>}
                {row === 7 && <span className={styles.fileLabel}>{FILES[fileIndex]}</span>}
              </button>
            )
          }),
        )}
        {dragged !== null && draggedPoint !== null && draggedPiece !== null && (
          <span
            className={`${styles.piece} ${styles.draggedPiece}`}
            data-color={draggedPiece.color}
            data-testid="dragged-piece"
            aria-hidden="true"
            style={{ left: draggedPoint.x, top: draggedPoint.y, fontSize: dragged.size * 0.78 }}
          >
            {draggedPiece.glyph}{'︎'}
          </span>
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
      {controlsHost === undefined ? controls : controlsHost !== null && createPortal(controls, controlsHost)}
    </div>
  )
}

function moveSquareRole(move: string | null, square: string): 'from' | 'to' | 'none' {
  if (move === null) return 'none'
  if (move.slice(0, 2) === square) return 'from'
  if (move.slice(2, 4) === square) return 'to'
  return 'none'
}
