// Every note the owner wrote, under the Explorer's board (docs/specs/explorer.md, "Notes").
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import type { NoteSummary } from '../../shared/api/apiTypes'
import { failureView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { otherFailure } from './explorerNotes'
import { fetchNotes, NOTES_QUERY } from './openingExplorer'
import styles from './PositionReading.module.css'

/** The list, newest first; nothing until there is a note. {@code hrefAt} is the board's address at a position. */
export function YourNotes({ hrefAt, onSessionFailure }: {
  hrefAt: (fen: string) => string
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void
}) {
  const query = useQuery({ queryKey: [...NOTES_QUERY, 'list'], queryFn: ({ signal }) => fetchNotes(signal) })
  const failure = useReadFailure(query, otherFailure, onSessionFailure, ignoreFailure)
  const state = failureView(query, failure)
  if (state.kind === 'loading' || (state.kind === 'ready' && state.data.length === 0)) return null
  return <section className={styles.notes} aria-labelledby="your-notes-title">
    <h3 id="your-notes-title">Your notes</h3>
    {state.kind === 'failed'
      ? <div role="alert">
        <p>Your notes could not be loaded.</p>
        <button type="button" onClick={() => void query.refetch()}>Try again</button>
      </div>
      : <ul>
        {state.data.map((note) => <li key={note.fen}>
          <Link to={hrefAt(note.fen)}>{noteTitle(note)}</Link>
          <span>{new Date(note.updatedAt).toLocaleDateString()}</span>
          <p>{note.excerpt}</p>
        </li>)}
      </ul>}
  </section>
}

function noteTitle({ opening, fen }: NoteSummary) {
  if (opening !== null) return `${opening.eco} ${opening.name}`
  const [, toMove, , , , move] = fen.split(' ')
  return `Move ${move}, ${toMove === 'w' ? 'White' : 'Black'} to move`
}
