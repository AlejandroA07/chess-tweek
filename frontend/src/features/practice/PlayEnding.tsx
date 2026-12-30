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
    ({ text, answers, onCancel: () => onEnding(null) })
  const endStreak = { label: 'Abort', onChoose: () => onAbort(true) }
  const questions: Record<Ending, GameQuestion> = {
    resign: ask('This counts as a loss.', { label: 'Resign', onChoose: onResign }),
    draw: ask('A draw ends your winning streak.', { label: 'Draw', onChoose: onDraw }),
    abort: ask('The game will not count.', { label: 'Abort', onChoose: () => onAbort(false) }),
    'abort-losing': ask('You are losing, so this ends your winning streak.', endStreak),
    'abort-unjudged': ask('Stockfish could not check whether you are losing. Aborting now ends your winning streak.',
      { label: 'Try again', onChoose: () => onAbort(false) }, endStreak),
  }
  const start = (next: Ending, possible: boolean) => possible && !finished ? () => onEnding(next) : null
  return (
    <GameActions side={side} onSide={null} busy={busy} question={ending === null || finished ? null : questions[ending]}
      onAbort={start('abort', true)} onDraw={start('draw', canOfferDraw)} onResign={start('resign', moved)} />
  )
}
