// The results of one Woodpecker kind: the cycles of its set, then those of its earlier sets
// (docs/specs/woodpecker-method.md, "Results"). They take the board's place, which has room for the tables.
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { reportSessionFailure, type SessionFailure } from './PuzzlePlayer'
import puzzleStyles from './PuzzleTraining.module.css'
import styles from './Woodpecker.module.css'
import {
  loadWoodpeckerThemes,
  WOODPECKER_QUERY,
  type WoodpeckerEntry,
  type WoodpeckerSet,
  type WoodpeckerTheme,
} from './woodpeckerApi'
import { accuracy, pickedForText, setsWithResults, solvingTime, WOODPECKER_KINDS } from './woodpeckerText'

export function WoodpeckerResults({ entry, onSessionFailure }: {
  entry: WoodpeckerEntry
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const { name } = WOODPECKER_KINDS[entry.kind]
  // The results take focus when they open, so the keyboard scrolls them.
  const panelRef = useRef<HTMLElement>(null)
  useEffect(() => panelRef.current?.focus(), [])
  return <section ref={panelRef} className={styles.results} tabIndex={-1} aria-labelledby="woodpecker-results">
    <h3 id="woodpecker-results">Results: {name}</h3>
    {setsWithResults(entry).map((set) => <SetResults key={set.id} set={set} onSessionFailure={onSessionFailure}
      title={set.id === entry.current?.id ? name : `${name}, earlier set from ${dateText(set.createdAt)}`} />)}
  </section>
}

function dateText(instant: string) {
  return new Date(instant).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

function SetResults({ title, set, onSessionFailure }: {
  title: string
  set: WoodpeckerSet
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [showThemes, setShowThemes] = useState(false)
  return <div className={styles.result}>
    <h4>{title}</h4>
    <div className={styles.scroll}>
      <table aria-label={`Cycles: ${title}`}>
        <thead><tr>
          <th scope="col">Cycle</th><th scope="col">Days</th><th scope="col">Solving time</th>
          <th scope="col">Points</th><th scope="col">Accuracy</th><th scope="col">Missed</th>
        </tr></thead>
        <tbody>{set.cycles.map((cycle) => <tr key={cycle.number}>
          <th scope="row">{cycle.number}</th>
          <td>{cycle.days} (target {cycle.targetDays})</td>
          <td>
            {solvingTime(cycle.elapsedMillis)}
            {cycle.targetMillis !== null && ` (target ${solvingTime(cycle.targetMillis)})`}
          </td>
          <td>{cycle.points} of {cycle.maxPoints}</td>
          <td>{accuracy(cycle)}</td>
          <td>{cycle.done - cycle.solved} of {cycle.done}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <button className={puzzleStyles.textButton} type="button" aria-expanded={showThemes}
      aria-label={`${showThemes ? 'Hide' : 'Show'} accuracy by theme: ${title}`}
      onClick={() => setShowThemes((shown) => !shown)}>
      {showThemes ? 'Hide' : 'Show'} accuracy by theme
    </button>
    {showThemes && <ThemeResults title={title} set={set} onSessionFailure={onSessionFailure} />}
  </div>
}

/** The accuracy of each theme in each cycle, the weakest theme first. */
function ThemeResults({ title, set, onSessionFailure }: {
  title: string
  set: WoodpeckerSet
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const query = useQuery({
    queryKey: [...WOODPECKER_QUERY, 'themes', set.id],
    queryFn: ({ signal }) => loadWoodpeckerThemes(set.id, signal),
    refetchOnMount: 'always',
  })
  useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, false)
  if (view.kind === 'loading') return <p role="status">Loading the themes…</p>
  if (view.kind === 'error') return <p role="alert">The themes could not be loaded.</p>
  return <div className={styles.scroll}>
    <table aria-label={`Accuracy by theme: ${title}`}>
      <thead><tr>
        <th scope="col">Theme</th>
        {set.cycles.map(({ number }) => <th key={number} scope="col">Cycle {number}</th>)}
      </tr></thead>
      <tbody>{weakestFirst(view.data).map(({ theme, cycles }) => <tr key={theme}>
        <th scope="row">{pickedForText(theme)}</th>
        {set.cycles.map(({ number }) => {
          const result = cycles.find(({ cycle }) => cycle === number)
          return <td key={number}>
            {result === undefined ? '–' : `${accuracy(result)} (${result.solved} of ${result.done})`}
          </td>
        })}
      </tr>)}</tbody>
    </table>
  </div>
}

function weakestFirst(results: WoodpeckerTheme[]) {
  const share = (cycles: WoodpeckerTheme[]) =>
    cycles.reduce((sum, { solved }) => sum + solved, 0) / cycles.reduce((sum, { done }) => sum + done, 0)
  return [...new Set(results.map(({ theme }) => theme))]
    .map((theme) => ({ theme, cycles: results.filter((result) => result.theme === theme) }))
    .sort((a, b) => share(a.cycles) - share(b.cycles) || a.theme.localeCompare(b.theme))
}
