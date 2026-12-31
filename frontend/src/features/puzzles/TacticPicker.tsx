// The tactic to practise: a button with the chosen one, which opens the whole list with a search
// (docs/specs/tactical-recognition.md).
import { useEffect, useId, useRef, useState } from 'react'
import { formatCount } from './puzzleViews'
import styles from './TacticalRecognition.module.css'

type PickerEntry<K extends string> = { value: K; name: string; puzzles: number }

export function TacticPicker<K extends string>({ entries, chosen, onChoose }: {
  entries: PickerEntry<K>[]
  chosen: K
  onChoose: (value: K) => void
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }
  return (
    <div className={styles.field} onKeyDown={(event) => { if (open && event.key === 'Escape') close() }}>
      <span id={`${id}-label`}>Tactic</span>
      <button ref={buttonRef} id={`${id}-button`} className={styles.pickerButton} type="button" aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined} aria-labelledby={`${id}-label ${id}-button`} onClick={() => setOpen(!open)}>
        <span>{entries.find(({ value }) => value === chosen)?.name}</span>
      </button>
      {open && (
        <div id={`${id}-list`} className={styles.picker}>
          <PickerList entries={entries} chosen={chosen}
            onChoose={(value) => {
              close()
              onChoose(value)
            }} />
        </div>
      )}
    </div>
  )
}

function PickerList<K extends string>({ entries, chosen, onChoose }: {
  entries: PickerEntry<K>[]
  chosen: K
  onChoose: (value: K) => void
}) {
  const [text, setText] = useState('')
  const fieldRef = useRef<HTMLInputElement>(null)
  useEffect(() => fieldRef.current?.focus(), [])
  const words = text.toLowerCase().split(/\s+/).filter((word) => word !== '')
  const found = entries.filter(({ name }) => words.every((word) => name.toLowerCase().includes(word)))
  return (
    <>
      <input ref={fieldRef} type="search" aria-label="Search tactics" placeholder="Search tactics" maxLength={80} value={text}
        onChange={(event) => setText(event.target.value)} />
      {found.length === 0 && <p role="status">Nothing has that name.</p>}
      <ul aria-label="Tactics">
        {found.map(({ value, name, puzzles }) => (
          <li key={value}>
            <button type="button" aria-current={value === chosen || undefined} onClick={() => onChoose(value)}>
              <span>{name}</span>
              <span className={styles.count}>{formatCount(puzzles)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
