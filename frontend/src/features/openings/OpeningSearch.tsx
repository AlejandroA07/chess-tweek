import { useId, useState } from 'react'
import type { PuzzleCategory } from '../puzzles/puzzles'
import styles from './MyOpenings.module.css'

/** The most openings a search lists at once. */
const MAX_RESULTS = 20

/** Lower case, without accents, and other signs as spaces: "caro kann" finds "Caro-Kann". */
function searchable(text: string) {
  return text.normalize('NFD').replace(/\p{M}|['’]/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/** A search over openings with an Add button for each; {@code suggestions} show before anything is typed. */
export function OpeningSearch({ label, entries, suggestions = [], added, onAdd }: {
  label: string
  entries: PuzzleCategory[]
  suggestions?: PuzzleCategory[]
  added: (entry: PuzzleCategory) => boolean
  onAdd: (entry: PuzzleCategory) => void
}) {
  const id = useId()
  const [query, setQuery] = useState('')
  const words = searchable(query).split(' ').filter((word) => word !== '')
  const found = words.length === 0 ? suggestions : entries.filter((entry) => {
    const name = searchable(entry.name)
    return words.every((word) => name.includes(word))
  })
  return <div className={styles.search}>
    <label htmlFor={id}>{label}</label>
    <input id={id} type="search" value={query} maxLength={80} autoComplete="off" onChange={(event) => setQuery(event.target.value)} />
    <p className={styles.count} aria-live="polite">
      {words.length > 0 && found.length === 0 && 'No openings match.'}
      {found.length > MAX_RESULTS &&
        `Showing the ${MAX_RESULTS} with the most puzzles, of ${found.length.toLocaleString()}. Type more to find the others.`}
    </p>
    {found.length > 0 && <ul className={styles.results} aria-label={`${label}: results`}>
      {found.slice(0, MAX_RESULTS).map((entry) => <li key={`${entry.kind} ${entry.key}`}>
        <span>{entry.name} <span className={styles.count}>{entry.puzzles.toLocaleString()}</span></span>
        {added(entry)
          ? <span className={styles.count}>Added</span>
          : <button type="button" aria-label={`Add ${entry.name}`} onClick={() => onAdd(entry)}>Add</button>}
      </li>)}
    </ul>}
  </div>
}
