// Abort, Draw and Resign during a game against Stockfish, and what each asks first; and Take back and
// Hint in a casual one
// (docs/specs/bot-games.md, "The game's buttons", "Abort" and "Draw").
import { GameActions, type GameQuestion } from '../../shared/ui/GameActions'

/** What waits to be confirmed; the server found the owner losing, or Stockfish could not judge. */
export type Ending = 'resign' | 'draw' | 'abort' | 'abort-losing' | 'abort-unjudged'

export function PlayEnding({ ending, busy, finished, moved, canOfferDraw, casual, onTakeBack, onHint, hintLabel, onEnding, onResign, onDraw, onAbort }: {
  ending: Ending | null
  busy: boolean
  finished: boolean
  /** Before the owner's first move there is nothing to lose or to draw yet. */
  moved: boolean
  /** On the owner's move, once in each position. */
  canOfferDraw: boolean
  /** Nothing is at stake in a casual game, and it gives help. */
  casual: boolean
  /** Null while there is no move to take back. */
  onTakeBack: (() => void) | null
  /** Null while there is nothing more to show. */
  onHint: (() => void) | null
  hintLabel: string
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
    resign: ask(casual ? 'You lose this game. Your score stays as it is.' : 'This counts as a loss.', { label: 'Resign', onChoose: onResign }),
    draw: ask(casual ? 'Stockfish may refuse. Your score stays as it is.' : 'A draw ends your winning streak.', { label: 'Draw', onChoose: onDraw }),
    abort: ask(casual ? 'The game will not be saved.' : 'The game will not count.', { label: 'Abort', onChoose: () => onAbort(false) }),
    'abort-losing': ask('You are losing, so this ends your winning streak.', endStreak),
    'abort-unjudged': ask('Stockfish could not check whether you are losing. Aborting now ends your winning streak.',
      { label: 'Try again', onChoose: () => onAbort(false) }, endStreak),
  }
  const start = (next: Ending, possible: boolean) => possible && !finished ? () => onEnding(next) : null
  return (
    <GameActions side={null} onTakeBack={casual ? onTakeBack : undefined} onHint={casual ? onHint : undefined} hintLabel={hintLabel}
      busy={busy} question={ending === null || finished ? null : questions[ending]}
      onAbort={start('abort', true)} onDraw={start('draw', canOfferDraw)} onResign={start('resign', moved)} />
  )
}
