// Asks for Stockfish's verdict on the move on the board while the verdicts are on.
import { useEffect, useEffectEvent, useState } from 'react'
import type { GameMove, GuidedGame as Game } from './guidedGameApi'
import { keptReview } from './guidedGamePosition'

/** How long a move stepped back to stays on the board before it is judged, so quick steps ask nothing. */
const STEP_WAIT_MS = 250

/**
 * Judges {@code move} once when it has no verdict yet: played with the verdicts off, or by the
 * other side. A failure is said once, and the move is judged again only when asked.
 */
export function useMoveVerdict({ game, move, on, earlier, busy, judge }: {
  game: Game | null
  move: GameMove | null
  on: boolean
  /** Whether the move was stepped back to. */
  earlier: boolean
  busy: boolean
  judge: (ply: number, failed: (text: string) => void) => Promise<void>
}) {
  const [failure, setFailure] = useState<{ key: string; text: string } | null>(null)
  const key = game === null || move === null ? null : `${game.id} ${move.ply} ${move.fen}`
  const failed = on && failure !== null && failure.key === key
  const ply = move !== null && on && !busy && !failed && keptReview(move) === null ? move.ply : null
  const ask = useEffectEvent((at: number, asked: string) => {
    // Nothing is asked twice by itself; a lost session says nothing here.
    void judge(at, (text) => setFailure({ key: asked, text }))
  })
  useEffect(() => {
    if (ply === null || key === null) return
    const timer = setTimeout(() => ask(ply, key), earlier ? STEP_WAIT_MS : 0)
    return () => clearTimeout(timer)
  }, [ply, key, earlier])
  return { verdictError: failed ? failure.text : null, retryVerdict: () => setFailure(null) }
}
