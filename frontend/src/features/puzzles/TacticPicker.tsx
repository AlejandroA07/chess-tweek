// One choice out of many beside the board: a button with what is chosen, which opens the list to
// choose from, in sections and with a search (docs/specs/pattern-families.md).
import { useEffect, useId, useRef, useState } from 'react'
import styles from './TacticPatterns.module.css'

export type PickerEntry<K extends string> = { key: K; name: string; detail?: string; count: string }
/** A section folds under its title; without a title its entries always show. */
export type PickerSection<K extends string> = { title: string | null; entries: PickerEntry<K>[] }

export function TacticPicker<K extends string>({ label, search, sections, chosen, onChoose }: {
  label: string
  /** The name of the search field. */
  search: string
  sections: PickerSection<K>[]
  chosen: PickerEntry<K>
  onChoose: (key: K) => void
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
      <span id={`${id}-label`}>{label}</span>
      <button ref={buttonRef} id={`${id}-button`} className={styles.pickerButton} type="button" aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined} aria-labelledby={`${id}-label ${id}-button`} onClick={() => setOpen(!open)}>
        <span>{chosen.name}</span>
      </button>
      {open && (
        <div id={`${id}-list`} className={styles.picker}>
          <PickerList search={search} sections={sections} chosen={chosen.key}
            onChoose={(key) => {
              close()
              onChoose(key)
            }} />
        </div>
      )}
    </div>
  )
}

function PickerList<K extends string>({ search, sections, chosen, onChoose }: {
  search: string
  sections: PickerSection<K>[]
  chosen: K
  onChoose: (key: K) => void
}) {
  const [text, setText] = useState('')
  const fieldRef = useRef<HTMLInputElement>(null)
  useEffect(() => fieldRef.current?.focus(), [])
  const words = text.toLowerCase().split(/\s+/).filter((word) => word !== '')
  const found = sections.map(({ title, entries }) => ({
    title,
    entries: entries.filter(({ name, detail }) => {
      const whole = `${title ?? ''} ${name} ${detail ?? ''}`.toLowerCase()
      return words.every((word) => whole.includes(word))
    }),
  })).filter(({ entries }) => entries.length > 0)
  return (
    <>
      <input ref={fieldRef} type="search" aria-label={search} placeholder={search} maxLength={80} value={text}
        onChange={(event) => setText(event.target.value)} />
      {found.length === 0 && <p role="status">Nothing has that name.</p>}
      {found.map((section) => (
        <Section key={section.title ?? ''} section={section} chosen={chosen} searching={words.length > 0} onChoose={onChoose} />
      ))}
    </>
  )
}

/** Open where the present choice is; a search opens every section that has something. */
function Section<K extends string>({ section: { title, entries }, chosen, searching, onChoose }: {
  section: PickerSection<K>
  chosen: K
  searching: boolean
  onChoose: (key: K) => void
}) {
  const [unfolded, setUnfolded] = useState(() => entries.some(({ key }) => key === chosen))
  const id = useId()
  const open = searching || title === null || unfolded
  return (
    <div>
      {title !== null && (
        <button id={id} className={styles.pickerSection} type="button" aria-expanded={open} disabled={searching}
          onClick={() => setUnfolded(!unfolded)}>{title}</button>
      )}
      {open && (
        <ul aria-labelledby={title === null ? undefined : id}>
          {entries.map((entry) => (
            <li key={entry.key}>
              <button type="button" aria-current={entry.key === chosen || undefined} onClick={() => onChoose(entry.key)}>
                <span>{entry.name}{entry.detail !== undefined && <>{' '}<small>{entry.detail}</small></>}</span>
                <span className={styles.count}>{entry.count}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
