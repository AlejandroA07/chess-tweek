/**
 * Query keys of server reads that more than one page shows. A key always goes with the same
 * request, so pages that share one share its cached answer and refresh together.
 */
export const queryKeys = {
  puzzleLists: ['puzzles', 'lists'],
  puzzleLadders: ['puzzles', 'ladders'],
  puzzleMastered: ['puzzles', 'mastered'],
  puzzleCategories: ['puzzles', 'categories'],
  ownOverview: ['own-puzzles', 'overview'],
  ownLists: ['own-puzzles', 'lists'],
  ownMastered: ['own-puzzles', 'mastered'],
  thinkingGuideCounts: ['thinking-guide', 'counts'],
} as const
