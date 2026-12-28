// The opponent's reply settings in the Explorer and their checks. Moved from GuidedGame.tsx.
import { useState } from 'react'
import type { GuidedGame as Game, Opponent, SavedGames } from './guidedGameApi'
import { nearestRating } from './botRatings'
import type { ReplySettings } from './GuidedGameSettings'
import { useStoredSwitch } from './useStoredSwitch'

/**
 * The switches, remembered on this computer, and how the opponent replies while Autoreplay
 * is on: by rank or range, and Stockfish's rating where no games are left, checked against the
 * limits the saved games report (docs/specs/explorer.md, "The switches").
 */
export function useReplySettings(initialGame: Game | null, savedGames: SavedGames | null) {
  // On the first visit nothing replies and nothing is judged (owner decision, 2026-12-28).
  const [autoreplay, setAutoreplay] = useStoredSwitch('chess-tweek.explorer.autoreplay', false)
  const [stockfishReplies, setStockfishReplies] = useStoredSwitch('chess-tweek.explorer.stockfish-replies', true)
  const [verdicts, setVerdicts] = useStoredSwitch('chess-tweek.explorer.stockfish-verdicts', false)
  const [studies, setStudies] = useStoredSwitch('chess-tweek.explorer.studies', true)
  // Only until the owner has tried both columns and keeps one (docs/specs/explorer.md, decision 11).
  const [readingRight, setReadingRight] = useStoredSwitch('chess-tweek.explorer.reading-right', false)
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
  const switches = { autoreplay, setAutoreplay, stockfishReplies, setStockfishReplies, verdicts, setVerdicts, studies, setStudies, readingRight, setReadingRight }
  return { ...switches, reply, setReply, rating, setRating, limits, ratingValue, rangeError, settingsReady, opponent }
}
