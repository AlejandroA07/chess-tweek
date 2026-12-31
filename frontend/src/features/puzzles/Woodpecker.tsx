// Woodpecker on one screen: the set and its choices to the left of the board, and the puzzle to its
// right (docs/specs/woodpecker-method.md, "The page").
import { useEffect, useId, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { storeResult } from '../../shared/api/queryClient'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { BoardBesideChoices, BoardWithChoices } from '../../shared/ui/BoardLayout'
import { CornerLink } from '../../shared/ui/CornerLink'
import { THINKING_HOME } from '../practice/trainingRoutes'
import { FeatureRating } from './FeatureRating'
import { reportSessionFailure, type SessionFailure } from './PuzzlePlayer'
import puzzleStyles from './PuzzleTraining.module.css'
import { StartingBoard } from './StartingBoard'
import choiceStyles from './TacticPatterns.module.css'
import {
  createWoodpeckerSet,
  loadWoodpecker,
  WOODPECKER_QUERY,
  type Woodpecker as WoodpeckerOverview,
  type WoodpeckerEntry,
  type WoodpeckerKind,
} from './woodpeckerApi'
import { entryOf, readSetChoice, saveSetChoice } from './woodpeckerChoice'
import { WoodpeckerPlayer } from './WoodpeckerPlayer'
import { currentCycle, setChoiceText, startFailureText, WOODPECKER_KINDS } from './woodpeckerText'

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

  return <div className={choiceStyles.page}>
    <CornerLink href={THINKING_HOME} label="Back to Practice dashboard" />
    <h2 className={puzzleStyles.visuallyHidden}>The board</h2>
    <BoardWithChoices label="Woodpecker" choices={<>
      {overview !== undefined && entry !== undefined && <>
        <SetChoice kinds={overview.kinds} chosen={entry.kind} onChoose={choose} />
        <SetNotes entry={entry} />
        {overview.library !== 'ready' && <div className={choiceStyles.notes}><p role="status">{LIBRARY_TEXT[overview.library]}</p></div>}
        <NewSet key={entry.kind} entry={entry} overview={overview} onSessionFailure={onSessionFailure}
          onReplaced={() => setReplaced(replaced + 1)} />
      </>}
      {failed && <div className={puzzleStyles.inlineError} role="alert">
        <p>Woodpecker could not be loaded.</p>
        <button className={puzzleStyles.secondaryButton} type="button" onClick={reload}>Try again</button>
      </div>}
      {overview === undefined && !failed && <p role="status">Loading Woodpecker…</p>}
      {overview !== undefined && <Settings onChanged={reload} />}
    </>}>
      {overview !== undefined && entry !== undefined
        ? <WoodpeckerPlayer key={`${entry.kind}/${replaced}`} entry={entry} libraryReady={overview.library === 'ready'}
            onStart={() => choose(entry.kind)} onSessionFailure={onSessionFailure} />
        : <BoardBesideChoices board={<StartingBoard />} info={null} controls={null} />}
    </BoardWithChoices>
  </div>
}

function SetChoice({ kinds, chosen, onChoose }: {
  kinds: WoodpeckerEntry[]
  chosen: WoodpeckerKind
  onChoose: (kind: WoodpeckerKind) => void
}) {
  const id = useId()
  return <div className={choiceStyles.field}>
    <label htmlFor={id}>Set</label>
    <select id={id} value={chosen} onChange={(event) => {
      const next = kinds.find(({ kind }) => kind === event.target.value)
      if (next !== undefined) onChoose(next.kind)
    }}>
      {kinds.map((entry) => <option key={entry.kind} value={entry.kind}>{setChoiceText(entry)}</option>)}
    </select>
  </div>
}

/** What the set holds, how far the owner is, and the method in short. */
function SetNotes({ entry: { kind, current: set } }: { entry: WoodpeckerEntry }) {
  return <>
    <div className={choiceStyles.notes}><p>{WOODPECKER_KINDS[kind].detail}</p></div>
    {set !== null && <dl className={puzzleStyles.facts}>
      <div><dt>Cycle</dt><dd>{currentCycle(set).number} of up to 7</dd></div>
      <div><dt>Puzzles done</dt><dd>{currentCycle(set).done} of {set.size}</dd></div>
      <div><dt>Ratings</dt><dd>{set.low}–{set.high - 1}</dd></div>
    </dl>}
    <div className={choiceStyles.notes}>
      <p>
        Solve one set of puzzles, then the same set again in half the days, until you solve all of it in one day.
        There are no hints, and a wrong move ends the puzzle. Nothing here counts in your Training Lists.
      </p>
    </div>
  </>
}

/** Ends a set that is not finished for a new one, after asking. The player starts a kind's first set and the one after a finished set. */
function NewSet({ entry: { kind, current: set }, overview, onReplaced, onSessionFailure }: {
  entry: WoodpeckerEntry
  overview: WoodpeckerOverview
  onReplaced: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const askRef = useRef<HTMLButtonElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const wasAsking = useRef(false)
  const id = useId()
  const ready = overview.library === 'ready'
  const range = `${overview.low}–${overview.high - 1}`

  // The question takes focus at its safest control, and gives it back to the button that asked.
  useEffect(() => {
    if (asking) keepRef.current?.focus()
    else if (wasAsking.current) askRef.current?.focus()
    wasAsking.current = asking
  }, [asking])

  if (set === null || set.status === 'finished') return null

  const replace = async () => {
    setBusy(true)
    setError(null)
    try {
      await storeResult(queryClient, WOODPECKER_QUERY, await createWoodpeckerSet(kind))
      onReplaced()
    } catch (requestError) {
      reportSessionFailure(requestError, onSessionFailure)
      setError(startFailureText(requestError, kind))
      void queryClient.invalidateQueries({ queryKey: WOODPECKER_QUERY })
    } finally {
      setBusy(false)
      setAsking(false)
    }
  }

  return <div className={choiceStyles.notes}>
    {set.ratingChanged && <p>
      Your Woodpecker rating changed. This set keeps its puzzles. A new set has puzzles rated {range} and starts
      at cycle 1.
    </p>}
    {!asking && <button ref={askRef} className={puzzleStyles.textButton} type="button" disabled={!ready}
      onClick={() => setAsking(true)}>
      Start a new set
    </button>}
    {asking && <div className={puzzleStyles.confirm} role="group" aria-labelledby={id}>
      <p id={id}>
        <strong>End this set?</strong> Its results stay under Results, but you cannot go on with it. The new set has
        puzzles rated {range}.
      </p>
      <div className={puzzleStyles.playerActions}>
        <button ref={keepRef} className={puzzleStyles.secondaryButton} type="button" disabled={busy}
          onClick={() => setAsking(false)}>Keep this set</button>
        <button className={puzzleStyles.dangerButton} type="button" disabled={busy || !ready}
          onClick={() => void replace()}>End it and start a new set</button>
      </div>
    </div>}
    {error !== null && <p className={puzzleStyles.error} role="alert">{error}</p>}
  </div>
}

/** Woodpecker's own rating. It stays on the page while it is folded away, to notice when new puzzles are ready. */
function Settings({ onChanged }: { onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return <div className={choiceStyles.settings}>
    <button className={puzzleStyles.textButton} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      Settings
    </button>
    <div id={id} hidden={!open}>
      <FeatureRating feature="woodpecker" name="Woodpecker" onReady={onChanged} onChanged={onChanged} />
    </div>
  </div>
}
