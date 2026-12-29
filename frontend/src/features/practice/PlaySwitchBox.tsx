// The box behind the settings button: the switch for the most common moves (docs/specs/bot-games.md).
import { Switch } from './GuidedGameSettings'
import { useBoardPopover } from './useBoardPopover'
import styles from './ThinkingPractice.module.css'

export function PlaySwitchBox({ id, on, disabled, within, onTurn, onClose }: {
  id: string
  on: boolean
  disabled: boolean
  /** The element that holds this box and the button that opens it. */
  within: HTMLElement | null
  onTurn: (on: boolean) => void
  onClose: () => void
}) {
  const boxRef = useBoardPopover(id, within, onClose)
  return (
    <section id={id} ref={boxRef} className={`${styles.compact} ${styles.settingsBox}`} role="dialog" aria-label="Settings" tabIndex={-1}>
      <div className={styles.switches}>
        <Switch label="Most common moves" on={on} disabled={disabled} onTurn={onTurn} />
      </div>
      <p className={styles.reason}>
        A game that shows them does not count, won or lost, even if you turn them off again.
      </p>
    </section>
  )
}
