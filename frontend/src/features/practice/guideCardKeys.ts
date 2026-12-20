// The Thinking Guide's address and card keys, apart from the cards so the app shell can read its
// routes without loading them.

/**
 * The Thinking Guide (docs/specs/thinking-guide.md): four cards played against Stockfish's
 * best moves, each continuing from the games finished in the card before it.
 */
export const THINKING_GUIDE = '#/training/thinking-guide'

const GUIDE_CARD_KEYS = [
  'opening-readiness', 'active-middlegame', 'calculation-and-plans', 'conversion-and-endgame',
] as const

export type GuideCardKey = (typeof GUIDE_CARD_KEYS)[number]

export function isGuideCardKey(value: string): value is GuideCardKey {
  return (GUIDE_CARD_KEYS as readonly string[]).includes(value)
}
