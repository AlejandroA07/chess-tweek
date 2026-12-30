// The owner's timer (docs/specs/bot-games.md, "The timer"): the same box before a game, where its
// minutes are edited in place, and during one, where it counts down.
import { useState } from 'react'
import { BoardIcon } from './GuidedGame'
import { Switch } from './GuidedGameSettings'
import { clockText, stepMinutes, typedMinutes } from './playText'
import styles from './ThinkingPractice.module.css'

export function RunningTimer({ ownerMs, running }: { ownerMs: number; running: boolean }) {
  return (
    <div className={styles.clock} role="timer" aria-label="Your clock" data-running={running || undefined}>
      {clockText(ownerMs)}
    </div>
  )
}

export function TimerSetting({ minutes, max, on, disabled, onMinutes, onTurn }: {
  minutes: number
  max: number
  on: boolean
  disabled: boolean
  onMinutes: (minutes: number) => void
  onTurn: (on: boolean) => void
}) {
  // What is being typed, which may be empty for a moment; null shows the minutes as they are set.
  const [typed, setTyped] = useState<string | null>(null)
  const text = typed ?? String(minutes)
  const locked = disabled || !on
  const step = (direction: 1 | -1) => {
    setTyped(null)
    onMinutes(stepMinutes(minutes, direction, max))
  }
  return (
    <div className={styles.timerSetting}>
      <div className={styles.clock} role="group" aria-label="Your clock" data-off={!on || undefined}>
        <input
          type="text"
          inputMode="numeric"
          role="spinbutton"
          aria-label="Your minutes"
          aria-valuenow={minutes}
          aria-valuemin={1}
          aria-valuemax={max}
          maxLength={3}
          autoComplete="off"
          disabled={locked}
          value={text}
          style={{ width: `${Math.max(2, text.length)}ch` }}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, '')
            setTyped(digits)
            const next = typedMinutes(digits, max)
            if (next !== null) onMinutes(next)
          }}
          onBlur={() => setTyped(null)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
            event.preventDefault()
            step(event.key === 'ArrowUp' ? 1 : -1)
          }}
        />
        <span aria-hidden="true">:00</span>
        <span className={styles.timerSteps}>
          <button type="button" tabIndex={-1} aria-label="More time" disabled={locked || minutes >= max} onClick={() => step(1)}>
            <BoardIcon name="up" />
          </button>
          <button type="button" tabIndex={-1} aria-label="Less time" disabled={locked || minutes <= 1} onClick={() => step(-1)}>
            <BoardIcon name="down" />
          </button>
        </span>
      </div>
      <Switch label="Timer" on={on} disabled={disabled} onTurn={onTurn} />
    </div>
  )
}
