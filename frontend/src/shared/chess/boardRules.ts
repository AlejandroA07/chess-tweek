// The chess rules the boards play by: reading a position, legal moves, castling, en passant, and
// attacks. Moved from ChessBoard.tsx.

export type BoardOrientation = 'white' | 'black'

export type Piece = { color: 'white' | 'black'; glyph: string; kind: string }

export type Side = Piece['color']

export type Placement = (Piece | null)[][]

export type BoardStep = {
  placement: Placement
  side: Side
  lastMove: string | null
  castling: string
  enPassant: string | null
}

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

// Filled glyphs for both colors; CSS colors them. U+FE0E keeps macOS from drawing emoji.
export const GLYPHS: Record<string, string> = {
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
}

/** Reads the piece placement of a FEN into rank 8 → 1, file a → h; null for an unreadable FEN. */
export function parsePlacement(fen: string): (Piece | null)[][] | null {
  const rows = fen.split(' ')[0]?.split('/') ?? []
  if (rows.length !== 8) return null
  const board: (Piece | null)[][] = []
  for (const row of rows) {
    const squares: (Piece | null)[] = []
    for (const character of row) {
      if (/[1-8]/.test(character)) {
        for (let index = 0; index < Number(character); index += 1) squares.push(null)
      } else {
        const glyph = GLYPHS[character.toLowerCase()]
        if (glyph === undefined) return null
        squares.push({
          color: character === character.toUpperCase() ? 'white' : 'black',
          glyph,
          kind: character.toLowerCase(),
        })
      }
    }
    if (squares.length !== 8) return null
    board.push(squares)
  }
  return board
}

export function squareName(rankIndex: number, fileIndex: number) {
  return `${FILES[fileIndex]}${8 - rankIndex}`
}

export function pieceForSquare(placement: (Piece | null)[][], square: string) {
  const file = FILES.indexOf(square[0])
  const rank = 8 - Number(square[1])
  return placement[rank]?.[file] ?? null
}

export function sideFromFen(fen: string): Side {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white'
}

export function oppositeSide(side: Side): Side {
  return side === 'white' ? 'black' : 'white'
}

export const NO_MOVES: readonly string[] = []

/** The history index shown first: after {@code shownMoves} moves, or the last one. */
export function firstShown(length: number, shownMoves: number | null) {
  const last = Math.max(0, length - 1)
  return shownMoves === null ? last : Math.min(last, Math.max(0, shownMoves))
}

export function createHistory(
  fen: string,
  solution: string | null,
  line: readonly string[] = NO_MOVES,
  initialLastMove: string | null = null,
): BoardStep[] {
  const initial = parsePlacement(fen)
  if (initial === null) return []
  const fields = fen.split(' ')
  const side = sideFromFen(fen)
  const initialStep: BoardStep = {
    placement: initial,
    side,
    lastMove: initialLastMove,
    castling: fields[2] === undefined || fields[2] === '-' ? '' : fields[2],
    enPassant: fields[3] === undefined || fields[3] === '-' ? null : fields[3],
  }
  const history: BoardStep[] = [initialStep]
  for (const move of line) {
    history.push(applyMove(history[history.length - 1], move))
  }
  if (solution !== null) {
    history.push(applyMove(history[history.length - 1], solution))
  }
  return history
}

/** The step's position as a FEN. The move counters are not tracked. */
export function stepFen({ placement, side, castling, enPassant }: BoardStep) {
  const rows = placement.map((rank) => rank
    .map((piece) => piece === null ? '1' : piece.color === 'white' ? piece.kind.toUpperCase() : piece.kind)
    .join('')
    .replace(/1+/g, (empty) => String(empty.length)))
  return `${rows.join('/')} ${side === 'white' ? 'w' : 'b'} ${castling || '-'} ${enPassant ?? '-'} 0 1`
}

export function squareVector(from: string, to: string) {
  return {
    file: FILES.indexOf(to[0]) - FILES.indexOf(from[0]),
    rank: Number(to[1]) - Number(from[1]),
  }
}

export function isKnightVector(file: number, rank: number) {
  const absoluteFile = Math.abs(file)
  const absoluteRank = Math.abs(rank)
  return (absoluteFile === 1 && absoluteRank === 2) || (absoluteFile === 2 && absoluteRank === 1)
}

export function isChessMovementVector(from: string, to: string) {
  const { file, rank } = squareVector(from, to)
  const absoluteFile = Math.abs(file)
  const absoluteRank = Math.abs(rank)
  if (absoluteFile === 0 && absoluteRank === 0) return false
  return file === 0 || rank === 0 || absoluteFile === absoluteRank || isKnightVector(file, rank)
}

export function applyMove(step: BoardStep, move: string): BoardStep {
  const { placement } = step
  const fromFile = FILES.indexOf(move[0])
  const fromRank = 8 - Number(move[1])
  const toFile = FILES.indexOf(move[2])
  const toRank = 8 - Number(move[3])
  const source = placement[fromRank]?.[fromFile]
  if (source === undefined || source === null || placement[toRank]?.[toFile] === undefined) return step

  const next = placement.map((rank) => [...rank])
  if (source.kind === 'p' && fromFile !== toFile && next[toRank][toFile] === null && step.enPassant === move.slice(2, 4)) {
    next[fromRank][toFile] = null
  }
  if (source.kind === 'k' && Math.abs(toFile - fromFile) === 2) {
    const rookFile = toFile > fromFile ? 7 : 0
    const rookDestination = toFile > fromFile ? 5 : 3
    next[fromRank][rookDestination] = next[fromRank][rookFile]
    next[fromRank][rookFile] = null
  }

  const promotion = move[4]
  next[fromRank][fromFile] = null
  next[toRank][toFile] = promotion === undefined
    ? source
    : { ...source, kind: promotion, glyph: GLYPHS[promotion] }

  let castling = step.castling
  const removeCastling = (rights: string) => {
    castling = [...castling].filter((right) => !rights.includes(right)).join('')
  }
  if (source.kind === 'k') removeCastling(source.color === 'white' ? 'KQ' : 'kq')
  if (move.slice(0, 2) === 'a1' || move.slice(2, 4) === 'a1') removeCastling('Q')
  if (move.slice(0, 2) === 'h1' || move.slice(2, 4) === 'h1') removeCastling('K')
  if (move.slice(0, 2) === 'a8' || move.slice(2, 4) === 'a8') removeCastling('q')
  if (move.slice(0, 2) === 'h8' || move.slice(2, 4) === 'h8') removeCastling('k')

  const enPassant = source.kind === 'p' && Math.abs(Number(move[3]) - Number(move[1])) === 2
    ? `${move[0]}${(Number(move[1]) + Number(move[3])) / 2}`
    : null
  return {
    placement: next,
    side: oppositeSide(step.side),
    lastMove: move,
    castling,
    enPassant,
  }
}

export function isLegalMove(step: BoardStep, move: string) {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) return false
  const from = move.slice(0, 2)
  const to = move.slice(2, 4)
  const source = pieceForSquare(step.placement, from)
  const target = pieceForSquare(step.placement, to)
  if (source === null || source.color !== step.side || target?.color === source.color || target?.kind === 'k') return false

  const { file, rank } = squareVector(from, to)
  const absoluteFile = Math.abs(file)
  const absoluteRank = Math.abs(rank)
  const promotion = move[4]
  const reachesLastRank = source.kind === 'p' && (to[1] === '1' || to[1] === '8')
  if ((promotion !== undefined) !== reachesLastRank) return false

  let followsPieceRules = false
  if (source.kind === 'p') {
    const direction = source.color === 'white' ? 1 : -1
    const startRank = source.color === 'white' ? '2' : '7'
    if (file === 0 && target === null) {
      followsPieceRules = rank === direction
        || (from[1] === startRank && rank === direction * 2 && pathIsClear(step.placement, from, to))
    } else if (absoluteFile === 1 && rank === direction) {
      followsPieceRules = target?.color === oppositeSide(source.color)
        || (step.enPassant === to && isEnPassantCapture(step.placement, source.color, from, to))
    }
  } else if (source.kind === 'n') {
    followsPieceRules = isKnightVector(file, rank)
  } else if (source.kind === 'b') {
    followsPieceRules = absoluteFile === absoluteRank && pathIsClear(step.placement, from, to)
  } else if (source.kind === 'r') {
    followsPieceRules = (file === 0 || rank === 0) && pathIsClear(step.placement, from, to)
  } else if (source.kind === 'q') {
    followsPieceRules = (file === 0 || rank === 0 || absoluteFile === absoluteRank)
      && pathIsClear(step.placement, from, to)
  } else if (source.kind === 'k') {
    followsPieceRules = absoluteFile <= 1 && absoluteRank <= 1
    if (rank === 0 && absoluteFile === 2) followsPieceRules = canCastle(step, from, to)
  }
  if (!followsPieceRules) return false

  return !kingIsAttacked(applyMove(step, move).placement, source.color)
}

export function pathIsClear(placement: Placement, from: string, to: string) {
  const fromFile = FILES.indexOf(from[0])
  const fromRank = 8 - Number(from[1])
  const toFile = FILES.indexOf(to[0])
  const toRank = 8 - Number(to[1])
  const fileStep = Math.sign(toFile - fromFile)
  const rankStep = Math.sign(toRank - fromRank)
  let file = fromFile + fileStep
  let rank = fromRank + rankStep
  while (file !== toFile || rank !== toRank) {
    if (placement[rank]?.[file] !== null) return false
    file += fileStep
    rank += rankStep
  }
  return true
}

export function isEnPassantCapture(placement: Placement, side: Side, from: string, to: string) {
  const captured = pieceForSquare(placement, `${to[0]}${from[1]}`)
  return captured?.kind === 'p' && captured.color === oppositeSide(side)
}

export function canCastle(step: BoardStep, from: string, to: string) {
  const side = step.side
  const homeRank = side === 'white' ? '1' : '8'
  if (from !== `e${homeRank}` || (to !== `g${homeRank}` && to !== `c${homeRank}`)) return false
  const kingSide = to[0] === 'g'
  const requiredRight = side === 'white' ? (kingSide ? 'K' : 'Q') : (kingSide ? 'k' : 'q')
  if (!step.castling.includes(requiredRight)) return false
  const rookSquare = `${kingSide ? 'h' : 'a'}${homeRank}`
  const rook = pieceForSquare(step.placement, rookSquare)
  if (rook?.kind !== 'r' || rook.color !== side || !pathIsClear(step.placement, from, rookSquare)) return false
  if (kingIsAttacked(step.placement, side)) return false

  const transit = `${kingSide ? 'f' : 'd'}${homeRank}`
  const transitPlacement = movePieceOnly(step.placement, from, transit)
  return !squareIsAttacked(transitPlacement, transit, oppositeSide(side))
}

export function movePieceOnly(placement: Placement, from: string, to: string) {
  const next = placement.map((rank) => [...rank])
  const fromFile = FILES.indexOf(from[0])
  const fromRank = 8 - Number(from[1])
  const toFile = FILES.indexOf(to[0])
  const toRank = 8 - Number(to[1])
  next[toRank][toFile] = next[fromRank][fromFile]
  next[fromRank][fromFile] = null
  return next
}

export function kingIsAttacked(placement: Placement, side: Side) {
  for (let rank = 0; rank < 8; rank += 1) {
    for (let file = 0; file < 8; file += 1) {
      const piece = placement[rank][file]
      if (piece?.kind === 'k' && piece.color === side) {
        return squareIsAttacked(placement, squareName(rank, file), oppositeSide(side))
      }
    }
  }
  return true
}

export function squareIsAttacked(placement: Placement, target: string, attacker: Side) {
  for (let rankIndex = 0; rankIndex < 8; rankIndex += 1) {
    for (let fileIndex = 0; fileIndex < 8; fileIndex += 1) {
      const piece = placement[rankIndex][fileIndex]
      if (piece?.color !== attacker) continue
      const from = squareName(rankIndex, fileIndex)
      const vector = squareVector(from, target)
      const absoluteFile = Math.abs(vector.file)
      const absoluteRank = Math.abs(vector.rank)
      if (piece.kind === 'p') {
        const direction = piece.color === 'white' ? 1 : -1
        if (absoluteFile === 1 && vector.rank === direction) return true
      } else if (piece.kind === 'n' && isKnightVector(vector.file, vector.rank)) {
        return true
      } else if (piece.kind === 'k' && absoluteFile <= 1 && absoluteRank <= 1) {
        return true
      } else if (piece.kind === 'b' && absoluteFile === absoluteRank && pathIsClear(placement, from, target)) {
        return true
      } else if (piece.kind === 'r' && (vector.file === 0 || vector.rank === 0) && pathIsClear(placement, from, target)) {
        return true
      } else if (piece.kind === 'q'
        && (vector.file === 0 || vector.rank === 0 || absoluteFile === absoluteRank)
        && pathIsClear(placement, from, target)) {
        return true
      }
    }
  }
  return false
}

export function squareLabel(square: string, piece: Piece | null) {
  if (piece === null) return `${square}, empty`
  const names: Record<string, string> = {
    p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
  }
  return `${square}, ${piece.color} ${names[piece.kind]}`
}
