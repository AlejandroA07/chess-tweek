// Resign and Abort during a game, and what each asks first (docs/specs/bot-games.md, "Abort").
import type { ReactNode } from 'react'
import styles from './ThinkingPractice.module.css'

/** What waits to be confirmed; the server found the owner losing, or Stockfish could not judge. */
export type Ending = 'resign' | 'abort' | 'abort-losing' | 'abort-unjudged'

export function PlayEnding({ ending, busy, canResign, onEnding, onResign, onAbort }: {
  ending: Ending | null
  busy: boolean
  /** Before the owner's first move there is nothing to lose yet. */
  canResign: boolean
  onEnding: (ending: Ending | null) => void
  onResign: () => void
  /** `endStreak` agrees that the winning streak ends with the game. */
  onAbort: (endStreak: boolean) => void
}) {
  if (ending === null) {
    return (
      <div className={styles.gameEnding}>
        <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => onEnding('abort')}>Abort</button>
        {canResign && (
          <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => onEnding('resign')}>Resign</button>
        )}
      </div>
    )
  }
  const ask = (text: string, label: string, onConfirm: () => void, extra: ReactNode = null) => (
    <div className={styles.gameEnding} role="group" aria-label={ending === 'resign' ? 'Resign?' : 'Abort?'}>
      <p role="status">{text}</p>
      <button className={styles.primaryButton} type="button" disabled={busy} onClick={onConfirm}>{label}</button>
      {extra}
      <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => onEnding(null)}>Keep playing</button>
    </div>
  )
  switch (ending) {
    case 'resign':
      return ask('Resigning counts as a loss.', 'Resign the game', onResign)
    case 'abort':
      return ask('An aborted game is not kept and does not count.', 'Abort the game', () => onAbort(false))
    case 'abort-losing':
      return ask('You are losing, so aborting ends your winning streak.', 'Abort and end the streak', () => onAbort(true))
    case 'abort-unjudged':
      return ask('Stockfish could not check whether you are losing. Try again, or abort and let your winning streak end.',
        'Abort and end the streak', () => onAbort(true), (
          <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => onAbort(false)}>Try again</button>
        ))
  }
}
