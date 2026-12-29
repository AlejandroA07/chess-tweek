import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { storeResult } from '../../shared/api/queryClient'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { routePath } from '../../shared/ui/routePath'
import { THINKING_HOME, WOODPECKER } from '../practice/trainingRoutes'
import { FeatureRating } from './FeatureRating'
import { reportSessionFailure, type SessionFailure } from './PuzzlePlayer'
import puzzleStyles from './PuzzleTraining.module.css'
import { PuzzleRequestError } from './puzzles'
import styles from './Woodpecker.module.css'
import {
  createWoodpeckerSet,
  loadWoodpecker,
  loadWoodpeckerThemes,
  startWoodpeckerCycle,
  type Woodpecker,
  type WoodpeckerEntry,
  type WoodpeckerKind,
  type WoodpeckerSet,
  type WoodpeckerTheme,
} from './woodpeckerApi'
import {
  accuracy,
  currentCycle,
  daysLeftText,
  daysText,
  pickedForText,
  solvingTime,
  WOODPECKER_KINDS,
} from './woodpeckerText'

const WOODPECKER_QUERY = ['woodpecker'] as const
/** How often the page asks whether the library has the puzzles of a new set yet. */
const LIBRARY_POLL_MS = 5_000

const LIBRARY_TEXT: Record<Exclude<Woodpecker['library'], 'ready'>, string> = {
  downloading: 'A new set needs the whole Puzzle Library. It can be made when the download in Settings is done.',
  preparing: 'The library is being prepared for the new rating. A new set can be made when that is done.',
  other_ratings: 'The library does not keep these ratings. Choose “Around my rating” for the Puzzle Library in Settings to make a new set.',
}

/** The Woodpecker page: a card for each set, then the results of every cycle. */
export function WoodpeckerHome({ onSessionFailure }: { onSessionFailure: (failure: SessionFailure) => void }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const query = useQuery({
    queryKey: WOODPECKER_QUERY,
    queryFn: ({ signal }) => loadWoodpecker(signal),
    refetchOnMount: 'always',
    refetchInterval: ({ state }) =>
      state.data?.library === 'preparing' || state.data?.library === 'downloading' ? LIBRARY_POLL_MS : false,
  })
  useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, false)
  const reload = () => void queryClient.invalidateQueries({ queryKey: WOODPECKER_QUERY })

  /** Makes a set or starts a cycle, then opens its first puzzle. */
  const begin = async (kind: WoodpeckerKind, request: () => Promise<Woodpecker>) => {
    setBusy(true)
    setError(null)
    try {
      await storeResult(queryClient, WOODPECKER_QUERY, await request())
      await navigate(routePath(`${WOODPECKER}/${kind}`))
    } catch (requestError) {
      reportSessionFailure(requestError, onSessionFailure)
      setError(requestError instanceof PuzzleRequestError && requestError.code === 'no_puzzle_available'
        ? kind === 'opening'
          ? 'The library has no puzzles for this set. It uses the openings on My Openings.'
          : 'The library has no puzzles for this set.'
        : 'That could not be started. Nothing has changed; try again.')
      reload()
    } finally {
      setBusy(false)
    }
  }

  return <div className={styles.page}>
    <Link className={puzzleStyles.backLink} to={routePath(THINKING_HOME)}>← Back to Practice dashboard</Link>
    {view.kind === 'loading' && <p role="status">Loading Woodpecker…</p>}
    {view.kind === 'error' && <div className={styles.set} role="alert">
      <p>Woodpecker could not be loaded.</p>
      <div className={puzzleStyles.actions}>
        <button className={puzzleStyles.secondaryButton} type="button" onClick={reload}>Try again</button>
      </div>
    </div>}
    {view.kind === 'ready' && <>
      <p>
        Solve one set of puzzles, then the same set again in half the days, until you solve all of it in one day.
        There are no hints, and a wrong move ends the puzzle. Nothing here counts in your Training Lists.
      </p>
      <FeatureRating feature="woodpecker" name="Woodpecker" onReady={reload} onChanged={reload} />
      {view.data.library !== 'ready' && <p role="status">{LIBRARY_TEXT[view.data.library]}</p>}
      {error !== null && <p className={puzzleStyles.error} role="alert">{error}</p>}
      <div className={styles.sets}>
        {view.data.kinds.map((entry) => <SetCard key={entry.kind} entry={entry} overview={view.data} busy={busy}
          onCreate={() => void begin(entry.kind, () => createWoodpeckerSet(entry.kind))}
          onCycle={(setId) => void begin(entry.kind, () => startWoodpeckerCycle(setId))} />)}
      </div>
      <Results kinds={view.data.kinds} onSessionFailure={onSessionFailure} />
    </>}
  </div>
}

function SetCard({ entry, overview, busy, onCreate, onCycle }: {
  entry: WoodpeckerEntry
  overview: Woodpecker
  busy: boolean
  onCreate: () => void
  onCycle: (setId: number) => void
}) {
  const [replacing, setReplacing] = useState(false)
  const { kind, current: set } = entry
  const { name, detail } = WOODPECKER_KINDS[kind]
  const id = `woodpecker-${kind}`
  const ready = overview.library === 'ready'
  const range = `${overview.low}–${overview.high - 1}`
  const finished = set?.status === 'finished'

  return <section className={styles.set} aria-labelledby={id}>
    <h2 id={id}>{name}</h2>
    <p>{detail}</p>
    {set !== null && <SetStatus set={set} />}
    <div className={puzzleStyles.actions}>
      {set?.status === 'solving' && <Link className={puzzleStyles.primaryLink} to={routePath(`${WOODPECKER}/${kind}`)}
        aria-label={`${started(set) ? 'Continue' : 'Start'} ${name}`}>
        {started(set) ? 'Continue' : 'Start'}
      </Link>}
      {(set?.status === 'resting' || set?.status === 'time_up') && <button className={puzzleStyles.primaryButton}
        type="button" disabled={busy} onClick={() => onCycle(set.id)}>
        Start cycle {currentCycle(set).number + 1}
      </button>}
      {(set === null || finished) && <button className={puzzleStyles.primaryButton} type="button"
        aria-label={`${finished ? 'Start a new set' : 'Start'}: ${name}`} disabled={busy || !ready} onClick={onCreate}>
        {finished ? 'Start a new set' : 'Start'}
      </button>}
    </div>
    {set !== null && !finished && <>
      {set.ratingChanged && <p>
        Your Woodpecker rating changed. This set keeps its puzzles. A new set has puzzles rated {range} and starts
        at cycle 1.
      </p>}
      {!replacing && <div className={puzzleStyles.actions}>
        <button className={set.ratingChanged ? puzzleStyles.secondaryButton : puzzleStyles.textButton} type="button"
          aria-label={`Start a new set: ${name}`} disabled={busy || !ready} onClick={() => setReplacing(true)}>
          Start a new set
        </button>
      </div>}
      {replacing && <div className={puzzleStyles.confirm} role="group" aria-labelledby={`${id}-replace`}>
        <p id={`${id}-replace`}>
          <strong>End this set?</strong> Its results stay below, but you cannot go on with it. The new set has puzzles
          rated {range}.
        </p>
        <div className={puzzleStyles.actions}>
          <button className={puzzleStyles.secondaryButton} type="button" autoFocus onClick={() => setReplacing(false)}>
            Keep this set
          </button>
          <button className={puzzleStyles.dangerButton} type="button" disabled={busy || !ready} onClick={onCreate}>
            End it and start a new set
          </button>
        </div>
      </div>}
    </>}
  </section>
}

function started(set: WoodpeckerSet) {
  return set.cycles.length > 1 || currentCycle(set).done > 0
}

function SetStatus({ set }: { set: WoodpeckerSet }) {
  const cycle = currentCycle(set)
  return <>
    <dl className={puzzleStyles.facts}>
      <div><dt>Cycle</dt><dd>{cycle.number} of up to 7</dd></div>
      <div><dt>Puzzles done</dt><dd>{cycle.done} of {set.size}</dd></div>
      <div><dt>Ratings</dt><dd>{set.low}–{set.high - 1}</dd></div>
    </dl>
    {set.status === 'solving' && <p>
      {daysLeftText(cycle)}.
      {cycle.targetMillis !== null && ` Target solving time: ${solvingTime(cycle.targetMillis)}.`}
    </p>}
    {set.status === 'time_up' && <p>
      The four weeks are over. The puzzles you did, {cycle.done}, become the set. Rest at least one full day, up to a
      week, before the next cycle.
    </p>}
    {set.status === 'resting' && <p>
      Cycle {cycle.number} took {daysText(cycle.days)}. Rest at least one full day, up to a week, then solve the set
      again in {daysText(Math.ceil(cycle.days / 2))}.
    </p>}
    {set.status === 'finished' && <p>
      {cycle.days === 1 ? 'You solved the whole set in one day. The set is finished.' : 'You did all seven cycles. The set is finished.'}
    </p>}
  </>
}

/** The cycles of every set in use, then those of the earlier sets. */
function Results({ kinds, onSessionFailure }: {
  kinds: WoodpeckerEntry[]
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const sets = [
    ...kinds.flatMap(({ kind, current }) => current === null ? [] : [{ kind, set: current, earlier: false }]),
    ...kinds.flatMap(({ kind, earlier }) => earlier.map((set) => ({ kind, set, earlier: true }))),
  ].filter(({ set }) => set.cycles[0].done > 0)
  if (sets.length === 0) return null
  return <section className={styles.results} aria-labelledby="woodpecker-results">
    <h2 id="woodpecker-results">Results</h2>
    {sets.map(({ kind, set, earlier }) => <SetResults key={set.id} set={set} onSessionFailure={onSessionFailure}
      title={`${WOODPECKER_KINDS[kind].name}${earlier ? `, earlier set from ${dateText(set.createdAt)}` : ''}`} />)}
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
    <h3>{title}</h3>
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
