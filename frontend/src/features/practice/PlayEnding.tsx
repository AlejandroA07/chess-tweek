// Abort, Draw and Resign during a game against Stockfish, and what each asks first
// (docs/specs/bot-games.md, "The game's buttons", "Abort" and "Draw").
import { GameActions, type GameQuestion } from '../../shared/ui/GameActions'
import type { BotGame } from './playApi'

/** What waits to be confirmed; the server found the owner losing, or Stockfish could not judge. */
export type Ending = 'resign' | 'draw' | 'abort' | 'abort-losing' | 'abort-unjudged'

export function PlayEnding({ side, ending, busy, finished, moved, canOfferDraw, onEnding, onResign, onDraw, onAbort }: {
  side: BotGame['ownerSide']
  ending: Ending | null
  busy: boolean
  finished: boolean
  /** Before the owner's first move there is nothing to lose or to draw yet. */
  moved: boolean
  /** On the owner's move, once in each position. */
  canOfferDraw: boolean
  onEnding: (ending: Ending | null) => void
  onResign: () => void
  onDraw: () => void
  /** `endStreak` agrees that the winning streak ends with the game. */
  onAbort: (endStreak: boolean) => void
}) {
  const ask = (text: string, ...answers: GameQuestion['answers']): GameQuestion =>
    ({ text, answers, onKeepPlaying: () => onEnding(null) })
  const endStreak = { label: 'Abort and end the streak', onChoose: () => onAbort(true) }
  const questions: Record<Ending, GameQuestion> = {
    resign: ask('Resigning counts as a loss.', { label: 'Resign the game', onChoose: onResign }),
    draw: ask('If Stockfish agrees, the game is a draw, and a draw ends your winning streak.',
      { label: 'Offer a draw', onChoose: onDraw }),
    abort: ask('An aborted game is not kept and does not count.', { label: 'Abort the game', onChoose: () => onAbort(false) }),
    'abort-losing': ask('You are losing, so aborting ends your winning streak.', endStreak),
    'abort-unjudged': ask('Stockfish could not check whether you are losing. Try again, or abort and let your winning streak end.',
      endStreak, { label: 'Try again', onChoose: () => onAbort(false) }),
  }
  const start = (next: Ending, possible: boolean) => possible && !finished ? () => onEnding(next) : null
  return (
    <GameActions side={side} onSide={null} busy={busy} question={ending === null || finished ? null : questions[ending]}
      onAbort={start('abort', true)} onDraw={start('draw', canOfferDraw)} onResign={start('resign', moved)} />
  )
}
