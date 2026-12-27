// The opponent's reply settings in Practice positions and their checks. Moved from GuidedGame.tsx.
import { useState } from 'react'
import type { GuidedGame as Game, Opponent, SavedGames } from './guidedGameApi'
import { nearestRating } from './botRatings'
import type { ReplySettings } from './GuidedGameSettings'

/**
 * How the opponent replies: Auto by rank or range, or Manual; and Stockfish's rating where no
 * games are left, checked against the limits the saved games report.
 */
export function useReplySettings(initialGame: Game | null, savedGames: SavedGames | null) {
  // The opponent's replies: the most played at 1400-1999 by rank (Auto), or chosen by the owner (Manual).
  const [manual, setManual] = useState(false)
  const [reply, setReply] = useState<ReplySettings>(() => {
    const opponent = initialGame?.opponent
    if (opponent?.kind !== 'common_replies') return { mode: 'rank', rank: 1, from: 1, to: 2 }
    return { mode: opponent.from === opponent.to ? 'rank' : 'range', rank: opponent.from, from: opponent.from, to: opponent.to }
  })
  // What the owner chose; until they choose, the rating of a reopened game or the standard rating.
  const [chosenRating, setRating] = useState<string | null>(initialGame === null ? null : String(nearestRating(initialGame.rating)))
  const rating = chosenRating ?? (savedGames === null ? '' : String(savedGames.ratings.standard))
  const limits = savedGames?.ratings ?? null
  const ratingValue = Number(rating)
  const rangeError = reply.mode === 'range' && reply.from > reply.to ? 'The first rank cannot come after the last.' : null
  const settingsReady = limits !== null && rangeError === null
  const opponent: Opponent = reply.mode === 'rank'
    ? { kind: 'common_replies', from: reply.rank, to: reply.rank }
    : { kind: 'common_replies', from: reply.from, to: reply.to }
  return { manual, setManual, reply, setReply, rating, setRating, limits, ratingValue, rangeError, settingsReady, opponent }
}
