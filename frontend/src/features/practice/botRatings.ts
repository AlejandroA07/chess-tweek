// The ratings Stockfish can play at (docs/specs/bot-games.md, decisions 7 and 8), as the server
// checks them.

export const LOWEST_RATING = 400
export const RATING_STEP = 50
/** The step after 3150 stands for no limit. */
export const FULL_STRENGTH = 3200
/** Below this Stockfish has no rating of its own, so the strength is an estimate. */
const LOWEST_MEASURED_RATING = 1350

/** Every rating to choose, from 400 to full strength. */
export const BOT_RATINGS = Array.from(
  { length: (FULL_STRENGTH - LOWEST_RATING) / RATING_STEP + 1 },
  (_, index) => LOWEST_RATING + index * RATING_STEP,
)

/** "1500", "800 (estimated)", or "Full strength". */
export function ratingText(rating: number) {
  if (rating === FULL_STRENGTH) return 'Full strength'
  return rating < LOWEST_MEASURED_RATING ? `${rating} (estimated)` : String(rating)
}

/** "Stockfish 1500", or "Stockfish at full strength". */
export function stockfishName(rating: number) {
  return rating === FULL_STRENGTH ? 'Stockfish at full strength' : `Stockfish ${rating}`
}

/** The rating to choose nearest to one kept from before the steps, such as 1523. */
export function nearestRating(rating: number) {
  return Math.min(FULL_STRENGTH, Math.max(LOWEST_RATING, Math.round(rating / RATING_STEP) * RATING_STEP))
}
