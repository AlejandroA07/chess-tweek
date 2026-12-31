// Woodpecker on one screen: the set and its Start to the left of the board, and the puzzle with the
// board's buttons to its right (docs/specs/woodpecker-method.md, "The page").
import { useId, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { BoardBesideChoices, BoardWithChoices } from '../../shared/ui/BoardLayout'
import { CornerLink } from '../../shared/ui/CornerLink'
import { THINKING_HOME } from '../practice/trainingRoutes'
import { reportSessionFailure, type SessionFailure } from './PuzzlePlayer'
import puzzleStyles from './PuzzleTraining.module.css'
import { StartingBoard } from './StartingBoard'
import styles from './Woodpecker.module.css'
import {
  loadWoodpecker,
  WOODPECKER_QUERY,
  type Woodpecker as WoodpeckerOverview,
  type WoodpeckerEntry,
  type WoodpeckerKind,
} from './woodpeckerApi'
import { entryOf, readSetChoice, saveSetChoice } from './woodpeckerChoice'
import { WoodpeckerPlayer } from './WoodpeckerPlayer'
import { averageMillis, currentCycle, solvingTime, targetPerPuzzle, WOODPECKER_KINDS } from './woodpeckerText'

/** How often the page asks whether the library has the puzzles of a new set yet. */
const LIBRARY_POLL_MS = 5_000

const LIBRARY_TEXT: Record<Exclude<WoodpeckerOverview['library'], 'ready'>, string> = {
  downloading: 'A new set needs the whole Puzzle Library. It can be made when the download in Settings is done.',
  preparing: 'The library is being prepared for the new rating. A new set can be made when that is done.',
  other_ratings: 'The library does not keep these ratings. Choose “Around my rating” for the Puzzle Library in Settings to make a new set.',
}

export function Woodpecker({ address, onSessionFailure }: {
  /** The set that the page's address asks for, in place of the last one. */
  address: WoodpeckerKind | null
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [choice, setChoice] = useState(() => address ?? readSetChoice())
  /** Where the player shows what comes next, among the choices, and Start, at their foot. */
  const [stepHost, setStepHost] = useState<HTMLDivElement | null>(null)
  const [startHost, setStartHost] = useState<HTMLDivElement | null>(null)
  /** A new set begins at cycle 1, so the player starts afresh with it. */
  const [replaced, setReplaced] = useState(0)
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: WOODPECKER_QUERY,
    queryFn: ({ signal }) => loadWoodpecker(signal),
    refetchOnMount: 'always',
    refetchInterval: ({ state }) =>
      state.data?.library === 'preparing' || state.data?.library === 'downloading' ? LIBRARY_POLL_MS : false,
  })
  useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const reload = () => void queryClient.invalidateQueries({ queryKey: WOODPECKER_QUERY })
  // The last answer stays when a later read fails, so an open puzzle is not lost with it.
  const overview = query.data
  const entry = overview && entryOf(overview.kinds, choice)
  const failed = query.isError && !query.isFetching

  const choose = (kind: WoodpeckerKind) => {
    setChoice(kind)
    saveSetChoice(kind)
  }

  return <div className={styles.page}>
    <CornerLink href={THINKING_HOME} label="Back to Practice dashboard" />
    <h2 className={puzzleStyles.visuallyHidden}>The board</h2>
    <BoardWithChoices label="Woodpecker" startRef={setStartHost} choices={<>
      {overview !== undefined && entry !== undefined && <>
        <SetChoice kinds={overview.kinds} chosen={entry.kind} onChoose={choose} />
        <SetNotes entry={entry} />
        <div ref={setStepHost} className={styles.step} />
        {entry.current?.ratingChanged === true && entry.current.status !== 'finished' && <p className={styles.note}>
          Your Woodpecker rating changed. This set keeps its puzzles. A new set has puzzles
          rated {overview.low}–{overview.high - 1} and starts at cycle 1: use the round arrow, New set, right of the board.
        </p>}
        {overview.library !== 'ready' && <p className={styles.note} role="status">{LIBRARY_TEXT[overview.library]}</p>}
        <p className={styles.note}>
          Solve one set of puzzles, then the same set again in half the days, until you solve all of it in one day.
          There are no hints, and a wrong move ends the puzzle. Nothing here counts in your Training Lists.
        </p>
      </>}
      {failed && <div className={puzzleStyles.inlineError} role="alert">
        <p>Woodpecker could not be loaded.</p>
        <button className={puzzleStyles.secondaryButton} type="button" onClick={reload}>Try again</button>
      </div>}
      {overview === undefined && !failed && <p role="status">Loading Woodpecker…</p>}
    </>}>
      {overview !== undefined && entry !== undefined
        ? <WoodpeckerPlayer key={`${entry.kind}/${replaced}`} entry={entry} overview={overview}
            stepHost={stepHost} startHost={startHost} replaced={replaced > 0} onReplaced={() => setReplaced(replaced + 1)}
            onStart={() => choose(entry.kind)} onSessionFailure={onSessionFailure} />
        : <BoardBesideChoices board={<StartingBoard />} info={null} controls={null} />}
    </BoardWithChoices>
  </div>
}

/** A box for each set, with its name only; where the chosen one stands is under the boxes. */
function SetChoice({ kinds, chosen, onChoose }: {
  kinds: WoodpeckerEntry[]
  chosen: WoodpeckerKind
  onChoose: (kind: WoodpeckerKind) => void
}) {
  const name = useId()
  return <fieldset className={styles.sets}>
    <legend className={puzzleStyles.visuallyHidden}>Set</legend>
    {kinds.map(({ kind }) => <label key={kind} className={styles.set}>
      <input type="radio" name={name} checked={kind === chosen} onChange={() => onChoose(kind)} />
      {WOODPECKER_KINDS[kind].name}
    </label>)}
  </fieldset>
}

/** What the set holds and how far the owner is in it. */
function SetNotes({ entry: { kind, current: set } }: { entry: WoodpeckerEntry }) {
  const cycle = set === null ? null : currentCycle(set)
  const average = cycle === null ? null : averageMillis(cycle)
  const target = set === null || cycle === null ? null : targetPerPuzzle(cycle, set.size)
  return <>
    <p className={styles.note}>{WOODPECKER_KINDS[kind].detail}</p>
    {set !== null && cycle !== null && <dl className={puzzleStyles.facts}>
      <div><dt>Cycle</dt><dd>{cycle.number} of up to 7</dd></div>
      <div><dt>Puzzles done</dt><dd>{cycle.done} of {set.size}</dd></div>
      <div><dt>Ratings</dt><dd>{set.low}–{set.high - 1}</dd></div>
      {average !== null && <div><dt>Average time</dt><dd>{solvingTime(average)} each</dd></div>}
      {target !== null && <div><dt>Target time</dt><dd>{solvingTime(target)} each</dd></div>}
    </dl>}
  </>
}
