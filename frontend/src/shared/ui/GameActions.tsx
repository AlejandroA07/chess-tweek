// The buttons under a game against an opponent: the side to play, and Abort, Draw and Resign
// (docs/specs/bot-games.md, "The game's buttons"). It holds no rules of any game: the page says what
// each button does, and what is asked first.
import { useId } from 'react'
import styles from './GameActions.module.css'

export type GameSide = 'white' | 'black'

/** What is asked before a game ends; the last way out is always to keep playing. */
export type GameQuestion = { text: string; answers: { label: string; onChoose: () => void }[]; onKeepPlaying: () => void }

const ACTIONS = [
  { name: 'abort', label: 'Abort', icon: 'M6 6l12 12M18 6L6 18' },
  { name: 'draw', label: 'Draw', icon: 'M5 9.5h14M5 14.5h14' },
  { name: 'resign', label: 'Resign', icon: 'M6 21V4M6 4.5h12l-3 4 3 4H6' },
] as const

/** A null handler leaves its button in place, turned off. */
export function GameActions({ side, onSide, sideNote, onAbort, onDraw, onResign, question, busy }: {
  side: GameSide
  onSide: ((side: GameSide) => void) | null
  /** Why the side cannot be chosen, where that is not plain. */
  sideNote?: string
  onAbort: (() => void) | null
  onDraw: (() => void) | null
  onResign: (() => void) | null
  question: GameQuestion | null
  busy: boolean
}) {
  const name = useId()
  const handlers = { abort: onAbort, draw: onDraw, resign: onResign }
  return (
    <div className={styles.gameActions}>
      <div className={styles.bar} role="radiogroup" aria-label="Your side" title={sideNote}>
        {(['white', 'black'] as const).map((value) => (
          <label key={value} className={styles.side} data-side={value}>
            <input type="radio" name={name} checked={side === value} disabled={onSide === null || busy}
              onChange={() => onSide?.(value)} />
            <span className={styles.swatch} aria-hidden="true" />
            {value === 'white' ? 'White' : 'Black'}
          </label>
        ))}
      </div>
      {question === null ? (
        <div className={styles.bar} role="group" aria-label="End the game">
          {ACTIONS.map((action) => (
            <button key={action.name} className={styles.action} type="button" data-action={action.name}
              disabled={busy || handlers[action.name] === null} onClick={() => handlers[action.name]?.()}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={action.icon} />
              </svg>
              {action.label}
            </button>
          ))}
        </div>
      ) : (
        <div className={styles.question} role="group" aria-label="End the game?">
          <p role="status">{question.text}</p>
          {question.answers.map(({ label, onChoose }) => (
            <button key={label} type="button" data-answer disabled={busy} onClick={onChoose}>{label}</button>
          ))}
          <button type="button" disabled={busy} onClick={question.onKeepPlaying}>Keep playing</button>
        </div>
      )}
    </div>
  )
}
