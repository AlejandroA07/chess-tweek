// The buttons under a game against an opponent: rated or casual, the side to play, Take back and
// Hint, and Abort, Draw and Resign
// (docs/specs/bot-games.md, "The game's buttons"). It holds no rules of any game: the page says what
// each button does, and what is asked first.
import { useEffect, useEffectEvent, useId, useRef, type RefObject } from 'react'
import styles from './GameActions.module.css'

export type GameSide = 'white' | 'black'
export type GameMode = 'rated' | 'casual'

/** What is asked before a game ends; it can always be cancelled. */
export type GameQuestion = { text: string; answers: { label: string; onChoose: () => void }[]; onCancel: () => void }

const ACTIONS = [
  { name: 'abort', label: 'Abort', icon: 'M6 6l12 12M18 6L6 18' },
  { name: 'draw', label: 'Draw', icon: 'M5 9.5h14M5 14.5h14' },
  { name: 'resign', label: 'Resign', icon: 'M6 21V4M6 4.5h12l-3 4 3 4H6' },
] as const

const MODES = [{ value: 'rated', label: 'Rated' }, { value: 'casual', label: 'Casual' }] as const
const SIDES = [{ value: 'white', label: 'White' }, { value: 'black', label: 'Black' }] as const

/** A null handler leaves its button in place, turned off. */
export function GameActions({ mode, onMode, side, onSide, sideNote, onTakeBack, onHint, hintLabel = 'Hint', onAbort, onDraw, onResign, question, busy }: {
  /** Left out once the game has started, and where games have no modes. */
  mode?: GameMode
  onMode?: ((mode: GameMode) => void) | null
  /** Null once the game has started and the side is settled. */
  side: GameSide | null
  onSide?: ((side: GameSide) => void) | null
  /** Why the side cannot be chosen, where that is not plain. */
  sideNote?: string
  /** Left out where no move can be taken back at all. */
  onTakeBack?: (() => void) | null
  /** Left out where there are no hints at all. */
  onHint?: (() => void) | null
  /** What the next press gives, where that is not simply a hint. */
  hintLabel?: string
  onAbort: (() => void) | null
  onDraw: (() => void) | null
  onResign: (() => void) | null
  question: GameQuestion | null
  busy: boolean
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const handlers = { abort: onAbort, draw: onDraw, resign: onResign }
  return (
    <div className={styles.gameActions}>
      {mode !== undefined && <Choice label="Game mode" options={MODES} value={mode} busy={busy} onChange={onMode} />}
      {side !== null && <Choice label="Your side" note={sideNote} options={SIDES} value={side} busy={busy} onChange={onSide} />}
      {(onTakeBack !== undefined || onHint !== undefined) && (
        <div className={styles.bar} role="group" aria-label="Help">
          {onTakeBack !== undefined && (
            <button className={styles.help} type="button" disabled={busy || onTakeBack === null} onClick={() => onTakeBack?.()}>
              <ActionIcon path="M9 14L4 9l5-5M4 9h10a5.5 5.5 0 0 1 0 11h-4" />
              Take back
            </button>
          )}
          {onHint !== undefined && (
            <button className={styles.help} type="button" disabled={busy || onHint === null} onClick={() => onHint?.()}>
              <ActionIcon path="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3" />
              {hintLabel}
            </button>
          )}
        </div>
      )}
      <div ref={boxRef} className={styles.ends}>
        {question !== null && <Question question={question} busy={busy} within={boxRef} />}
        <div className={styles.bar} role="group" aria-label="End the game">
          {ACTIONS.map((action) => (
            <button key={action.name} className={styles.action} type="button" data-action={action.name}
              disabled={busy || handlers[action.name] === null} onClick={() => handlers[action.name]?.()}>
              <ActionIcon path={action.icon} />
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function ActionIcon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>
  )
}

/** One of two, side by side; without `onChange` it only shows what was decided. */
function Choice<T extends string>({ label, note, options, value, busy, onChange }: {
  label: string
  note?: string
  options: readonly { value: T; label: string }[]
  value: T
  busy: boolean
  onChange: ((value: T) => void) | null | undefined
}) {
  const name = useId()
  return (
    <div className={styles.bar} role="radiogroup" aria-label={label} title={note}>
      {options.map((option) => (
        <label key={option.value} className={styles.side} data-side={option.value}>
          <input type="radio" name={name} checked={value === option.value} disabled={!onChange || busy}
            onChange={() => onChange?.(option.value)} />
          {(option.value === 'white' || option.value === 'black') && <span className={styles.swatch} aria-hidden="true" />}
          {option.label}
        </label>
      ))}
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
