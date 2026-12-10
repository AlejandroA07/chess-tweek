import type { PlaythroughNode, PlaythroughTree } from './playthroughTree'

/**
 * The Thinking Guide (docs/planning/15-thinking-guide.md): five cards played against Stockfish's
 * best moves, each continuing from the games finished in the card before it.
 */
export const THINKING_GUIDE = '#/training/thinking-guide'

export type GuideCardKey = 'opening-readiness' | 'active-middlegame' | 'calculation-and-plans' | 'conversion-and-endgame' | 'endgame'

export type GuideCard = {
  key: GuideCardKey
  title: string
  /** The card's description on the Thinking Guide page. */
  detail: string
  /** What to think about in this phase, shown left of the board. */
  guidance: string[]
  /** Whether the card can be played yet; the later cards need kept lines (Part 2). */
  playable: boolean
}

export const GUIDE_CARDS: GuideCard[] = [
  {
    key: 'opening-readiness',
    title: 'Opening Readiness',
    detail: 'Play your London System or Caro-Kann Defense against Stockfish\'s best moves until you castle, within 10 moves.',
    guidance: [
      'Ask first what Stockfish\'s last move changed: what does it attack, and what does it want next?',
      'Develop the knights and bishops toward the centre, and take your share of the centre with pawns.',
      'Castle early, then connect the rooks. The line ends when you castle; after 10 moves without castling it ends with your king still in the centre.',
      'Do not move a piece twice or grab a pawn before your king is safe, unless it wins material by force.',
      'Before each move, check that every piece stays defended and nothing is left hanging.',
    ],
    playable: true,
  },
  {
    key: 'active-middlegame',
    title: 'Active Middlegame Play',
    detail: 'Continue a game you castled in for 5 more moves: improve your pieces and take away your opponent\'s plans.',
    guidance: [
      'Find your least active piece and give it a better square.',
      'Put the rooks on open files, or on files that will open.',
      'Look for the pawn break your structure wants, and prepare it.',
      'Ask what your opponent wants to do next, and stop it before it starts.',
    ],
    playable: false,
  },
  {
    key: 'calculation-and-plans',
    title: 'Calculation, Attack and Defense, and Plans',
    detail: 'Play on from your middlegame: calculate forcing lines, attack or defend with purpose, and let the structure choose the plan.',
    guidance: [
      'Choose two or three candidate moves and calculate each through your opponent\'s most forcing reply.',
      'Attack only with more pieces where the fight is than your opponent can bring to defend.',
      'When defending, look for active counterplay before passive defence.',
      'Let the pawn structure choose the plan: where it points, your pieces should follow.',
    ],
    playable: false,
  },
  {
    key: 'conversion-and-endgame',
    title: 'Conversion and Endgame',
    detail: 'Turn your position into the right endgame: play on until the endgame starts or Stockfish calls the game clearly won or lost.',
    guidance: [
      'When ahead, trade pieces, not pawns, and remove counterplay before you push.',
      'When behind, keep pieces on the board and make trouble.',
      'Before each trade, ask which endgame it leads to, and whether you want it.',
      'Count before you trade into a pawn ending: who gets there first?',
    ],
    playable: false,
  },
  {
    key: 'endgame',
    title: 'Endgame',
    detail: 'Play the endgame out to the end: checkmate, stalemate, or a draw by the rules.',
    guidance: [
      'Activate the king: in the endgame it is a strong piece.',
      'Create a passed pawn and push it; stop your opponent\'s.',
      'Put rooks behind passed pawns, yours or your opponent\'s.',
      'Count the moves in a pawn race before you start it, and know the opposition.',
    ],
    playable: false,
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

export type LineEnd =
  | { kind: 'castled'; moveNumber: number }
  | { kind: 'not_castled' }
  | null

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
