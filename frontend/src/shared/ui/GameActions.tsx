// The buttons under a game against an opponent: the side to play, and Abort, Draw and Resign
// (docs/specs/bot-games.md, "The game's buttons"). It holds no rules of any game: the page says what
// each button does, and what is asked first.
import { useEffect, useEffectEvent, useId, useRef, type RefObject } from 'react'
import styles from './GameActions.module.css'

export type GameSide = 'white' | 'black'

/** What is asked before a game ends; it can always be cancelled. */
export type GameQuestion = { text: string; answers: { label: string; onChoose: () => void }[]; onCancel: () => void }

const ACTIONS = [
  { name: 'abort', label: 'Abort', icon: 'M6 6l12 12M18 6L6 18' },
  { name: 'draw', label: 'Draw', icon: 'M5 9.5h14M5 14.5h14' },
  { name: 'resign', label: 'Resign', icon: 'M6 21V4M6 4.5h12l-3 4 3 4H6' },
] as const

/** A null handler leaves its button in place, turned off. */
export function GameActions({ side, onSide, sideNote, onAbort, onDraw, onResign, question, busy }: {
  /** Null once the game has started and the side is settled. */
  side: GameSide | null
  onSide?: ((side: GameSide) => void) | null
  /** Why the side cannot be chosen, where that is not plain. */
  sideNote?: string
  onAbort: (() => void) | null
  onDraw: (() => void) | null
  onResign: (() => void) | null
  question: GameQuestion | null
  busy: boolean
}) {
  const name = useId()
  const boxRef = useRef<HTMLDivElement>(null)
  const handlers = { abort: onAbort, draw: onDraw, resign: onResign }
  return (
    <div className={styles.gameActions}>
      {side !== null && (
        <div className={styles.bar} role="radiogroup" aria-label="Your side" title={sideNote}>
          {(['white', 'black'] as const).map((value) => (
            <label key={value} className={styles.side} data-side={value}>
              <input type="radio" name={name} checked={side === value} disabled={!onSide || busy}
                onChange={() => onSide?.(value)} />
              <span className={styles.swatch} aria-hidden="true" />
              {value === 'white' ? 'White' : 'Black'}
            </label>
          ))}
        </div>
      )}
      <div ref={boxRef} className={styles.ends}>
        {question !== null && <Question question={question} busy={busy} within={boxRef} />}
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
      </div>
    </div>
  )
}

/** Opens over the buttons, which stay where they are. Escape or a press elsewhere cancels. */
function Question({ question: { text, answers, onCancel }, busy, within }: {
  question: GameQuestion
  busy: boolean
  /** The element that holds the buttons and this box. */
  within: RefObject<HTMLElement | null>
}) {
  const popupRef = useRef<HTMLDivElement>(null)
  const textId = useId()
  const cancel = useEffectEvent(onCancel)
  useEffect(() => {
    const before = document.activeElement
    popupRef.current?.focus({ preventScroll: true })
    const pressed = (event: PointerEvent) => {
      if (event.target instanceof Node && within.current?.contains(event.target) !== true) cancel()
    }
    const typed = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel()
    }
    document.addEventListener('pointerdown', pressed)
    document.addEventListener('keydown', typed)
    return () => {
      document.removeEventListener('pointerdown', pressed)
      document.removeEventListener('keydown', typed)
      // The focus was in the box that is gone, so it goes back to the button that opened it.
      if (document.activeElement === document.body && before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [within])
  return (
    <div ref={popupRef} className={styles.question} role="dialog" aria-label="End the game?" aria-describedby={textId} tabIndex={-1}>
      <p id={textId}>{text}</p>
      <div className={styles.answers}>
        {answers.map(({ label, onChoose }) => (
          <button key={label} type="button" data-answer disabled={busy} onClick={onChoose}>{label}</button>
        ))}
        <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}
