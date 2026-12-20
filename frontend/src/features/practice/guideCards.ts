import type { PlaythroughNode, PlaythroughTree } from '../openings/playthroughTree'

/**
 * The Thinking Guide (docs/specs/thinking-guide.md): four cards played against Stockfish's
 * best moves, each continuing from the games finished in the card before it.
 */
export const THINKING_GUIDE = '#/training/thinking-guide'

export type GuideCardKey = 'opening-readiness' | 'active-middlegame' | 'calculation-and-plans' | 'conversion-and-endgame'

/**
 * Part of a card's guiding text: a heading and its points. A card with one part has no heading;
 * card 3 keeps the old course's module names as its headings (docs/specs/thinking-guide.md, decision 14).
 */
export type GuidancePart = { heading: string | null; points: string[] }

export type GuideCard = {
  key: GuideCardKey
  title: string
  /** The card's description on the Thinking Guide page. */
  detail: string
  /**
   * What to think about in this phase, shown left of the board: the old course's rules of thumb,
   * from the research into GM Igor Smirnov's public method, in original words.
   */
  guidance: GuidancePart[]
}

export const GUIDE_CARDS: GuideCard[] = [
  {
    key: 'opening-readiness',
    title: 'Opening Readiness',
    detail: 'Play your London System or Caro-Kann Defense against Stockfish\'s best moves until you castle, within 10 moves.',
    guidance: [{
      heading: null,
      points: [
        'Before each move, ask what Stockfish\'s last move changed: what does it attack, and what does it want next?',
        'Finish the opening\'s jobs first: develop the knights and bishops, take your share of the centre, castle, and connect the rooks.',
        'Do not attack before your pieces are out and your king is safe, unless the attack wins material by force.',
        'Trade only with a reason: an exchange that develops your opponent\'s pieces or opens lines to your king helps them.',
        'Do not move a piece twice or grab a pawn while your king is still in the centre.',
        'The line ends when you castle. After 10 moves without castling, it ends with your king still in the centre.',
      ],
    }],
  },
  {
    key: 'active-middlegame',
    title: 'Active Middlegame Play',
    detail: 'Continue a game you castled in for 5 more moves: improve your pieces and take away your opponent\'s plans.',
    guidance: [{
      heading: null,
      points: [
        'Find your least active piece and give it a better square.',
        'Go forward: once your position is safe, prefer moves that enter your opponent\'s half or create a threat.',
        'Occupy the centre with pawns and pieces, so your pieces can switch to either side.',
        'Restrict your opponent\'s pieces: take squares away before they can use them.',
        'Put the rooks on open files, or on files that will open.',
        'Ask what your opponent wants to do next, and stop it before it starts.',
      ],
    }],
  },
  {
    key: 'calculation-and-plans',
    title: 'Calculation, Attack and Defense, and Plans',
    detail: 'Play 10 more moves: calculate the forcing lines, attack or defend with purpose, and let the structure choose the plan.',
    guidance: [
      {
        heading: 'Calculation Discipline',
        points: [
          'List every check, capture, and threat, for both sides, before you choose.',
          'Choose two or three candidate moves and calculate each through your opponent\'s most forcing reply.',
          'Stop when the line reaches a quiet position you can judge: material, king safety, and activity.',
        ],
      },
      {
        heading: 'Attack and Defense',
        points: [
          'Attack only when you can bring more pieces to the target than your opponent can bring to defend it.',
          'Open lines toward the king you attack; keep them closed toward your own.',
          'When defending, look first for a counter-threat that also answers the threat. Defend passively only when there is none.',
        ],
      },
      {
        heading: 'Plans and Pawn Structures',
        points: [
          'Let the centre decide: with an open centre play with pieces; with a closed centre play where your pawns point.',
          'Find the pawn break your structure wants, and prepare it before you play it.',
          'Aim at weak pawns and squares that pawns can no longer defend.',
        ],
      },
    ],
  },
  {
    key: 'conversion-and-endgame',
    title: 'Conversion and Endgame',
    detail: 'Play the rest of the game out: convert an advantage or save a worse position, through the endgame to the finish.',
    guidance: [
      {
        heading: 'Conversion',
        points: [
          'When ahead, trade pieces, not pawns, and take away counterplay before you push.',
          'When behind, keep pieces on the board and make trouble: active pieces save worse positions.',
          'Before each trade, ask which endgame it leads to, and whether you want it.',
        ],
      },
      {
        heading: 'Endgame',
        points: [
          'Activate the king: in the endgame it is a strong piece.',
          'Create a passed pawn and push it; stop your opponent\'s.',
          'Put rooks behind passed pawns, yours or your opponent\'s.',
          'Count the moves in a pawn race before you start it, and know the opposition.',
        ],
      },
    ],
  },
]

export function guideCardHref(key: GuideCardKey) {
  return `${THINKING_GUIDE}/${key}`
}

export function guideCard(key: string): GuideCard | null {
  return GUIDE_CARDS.find((card) => card.key === key) ?? null
}

/** The most owner moves Opening Readiness allows before castling (owner decision, 2026-12-10). */
export const CASTLE_WITHIN_MOVES = 10

/** The owner moves a card plays before its line ends; Opening Readiness ends on castling instead. */
export const CARD_MOVES: Partial<Record<GuideCardKey, number>> = { 'active-middlegame': 5, 'calculation-and-plans': 10 }

export type LineEnd =
  | { kind: 'castled'; moveNumber: number }
  | { kind: 'not_castled' }
  | { kind: 'moves_done'; moves: number }
  | { kind: 'draw'; rule: DrawRule }
  | null

/** The draws by the rules that end Conversion and Endgame (decision 13); checkmate and stalemate come from the server. */
export type DrawRule = 'repetition' | 'fifty_moves' | 'insufficient_material'

/**
 * Whether {@code card}'s line ended at {@code node}; the tree's root is where the card starts.
 * {@code before} holds the positions of the game before the root, for a repetition.
 */
export function cardLineEnd(
  card: GuideCardKey, tree: PlaythroughTree, node: PlaythroughNode, before: readonly string[] = [],
): LineEnd {
  if (card === 'opening-readiness') return openingReadinessEnd(tree, node)
  if (card === 'conversion-and-endgame') {
    const rule = drawByRule([...before, ...positionsTo(tree, node)])
    return rule === null ? null : { kind: 'draw', rule }
  }
  const limit = CARD_MOVES[card]
  if (limit === undefined) return null
  return ownerMovesTo(tree, node) >= limit ? { kind: 'moves_done', moves: limit } : null
}

/**
 * Whether the owner's move {@code san}, after {@code ownerMovesBefore} of theirs in the card, ends its
 * line. {@code positions} is the game up to and including the position after the move.
 */
export function endsCardLine(card: GuideCardKey, san: string, ownerMovesBefore: number, positions: readonly string[] = []) {
  if (card === 'opening-readiness') return endsOpeningReadiness(san, ownerMovesBefore)
  if (card === 'conversion-and-endgame') return drawByRule(positions) !== null
  const limit = CARD_MOVES[card]
  return limit !== undefined && ownerMovesBefore + 1 >= limit
}

/** The card after {@code key}, where its kept lines continue; null for the last card. */
export function nextCard(key: GuideCardKey): GuideCard | null {
  return GUIDE_CARDS[GUIDE_CARDS.findIndex((card) => card.key === key) + 1] ?? null
}

/** The card before {@code key}, whose kept lines it continues; null for Opening Readiness. */
export function previousCard(key: GuideCardKey): GuideCard | null {
  const index = GUIDE_CARDS.findIndex((card) => card.key === key)
  return index > 0 ? GUIDE_CARDS[index - 1] : null
}

/**
 * Whether Opening Readiness ended at {@code node}: the owner castled there or earlier on the line,
 * or made their 10th move without castling. A game ended by checkmate or stalemate is told apart
 * by the move's own ending.
 */
export function openingReadinessEnd(tree: PlaythroughTree, node: PlaythroughNode): LineEnd {
  const ownerMoves: PlaythroughNode[] = []
  for (let item: PlaythroughNode | null = node; item !== null; item = item.parent === null ? null : tree.nodes[item.parent]) {
    if (item.by === 'owner') ownerMoves.unshift(item)
  }
  const castled = ownerMoves.findIndex((item) => isCastling(item.move?.san ?? ''))
  if (castled >= 0) return { kind: 'castled', moveNumber: castled + 1 }
  return ownerMoves.length >= CASTLE_WITHIN_MOVES ? { kind: 'not_castled' } : null
}

/** Whether a move ends Opening Readiness: a castling move, or the owner's 10th move. */
export function endsOpeningReadiness(san: string, ownerMovesBefore: number) {
  return isCastling(san) || ownerMovesBefore + 1 >= CASTLE_WITHIN_MOVES
}

/** Castling in SAN, with or without check or mate. */
export function isCastling(san: string) {
  return /^O-O(-O)?[+#]?$/.test(san)
}

/** How many owner moves lead to {@code node}, itself included. */
export function ownerMovesTo(tree: PlaythroughTree, node: PlaythroughNode) {
  let count = 0
  for (let item: PlaythroughNode | null = node; item !== null; item = item.parent === null ? null : tree.nodes[item.parent]) {
    if (item.by === 'owner') count++
  }
  return count
}

/** The positions from the tree's root to {@code node}, root first. */
export function positionsTo(tree: PlaythroughTree, node: PlaythroughNode): string[] {
  const positions: string[] = []
  for (let item: PlaythroughNode | null = node; item !== null; item = item.parent === null ? null : tree.nodes[item.parent]) {
    positions.unshift(item.fen)
  }
  return positions
}

/**
 * The draw by the rules at the last of {@code positions}, the game so far as FENs: the same position
 * a third time (pieces, side to move, castling, and en passant square alike), 100 plies without a
 * capture or pawn move (the FEN's halfmove clock), or too little material for either side to mate.
 */
export function drawByRule(positions: readonly string[]): DrawRule | null {
  const last = positions.at(-1)
  if (last === undefined) return null
  if (insufficientMaterial(last)) return 'insufficient_material'
  if (Number(last.split(' ')[4]) >= 100) return 'fifty_moves'
  const key = repetitionKey(last)
  return positions.filter((fen) => repetitionKey(fen) === key).length >= 3 ? 'repetition' : null
}

function repetitionKey(fen: string) {
  return fen.split(' ').slice(0, 4).join(' ')
}

/**
 * Whether neither side can mate: kings alone, a king and one knight or bishop against a king, or
 * kings with bishops only, all on squares of one colour.
 */
export function insufficientMaterial(fen: string) {
  const ranks = fen.split(' ')[0].split('/')
  const bishops: number[] = []
  let knights = 0
  for (let rank = 0; rank < ranks.length; rank++) {
    let file = 0
    for (const symbol of ranks[rank]) {
      if (/[1-8]/.test(symbol)) {
        file += Number(symbol)
        continue
      }
      const piece = symbol.toLowerCase()
      if (piece === 'p' || piece === 'r' || piece === 'q') return false
      if (piece === 'n') knights++
      if (piece === 'b') bishops.push((rank + file) % 2)
      file++
    }
  }
  if (knights + bishops.length <= 1) return true
  return knights === 0 && bishops.every((colour) => colour === bishops[0])
}
