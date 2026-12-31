// Tactical recognition on one screen: what to practise to the left of the board, and the puzzle to its
// right (docs/specs/tactical-recognition.md).
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { BoardButton } from '../../shared/chess/BoardButton'
import { IdleBoardControls } from '../../shared/chess/boardSteps'
import { BoardBesideChoices, BoardWithChoices } from '../../shared/ui/BoardLayout'
import { CornerLink } from '../../shared/ui/CornerLink'
import { useBoardPopover } from '../../shared/ui/useBoardPopover'
import { THINKING_HOME } from '../practice/trainingRoutes'
import { FeatureRating } from './FeatureRating'
import { CORPUS_QUERY, featureRating, requestCorpusStatus } from './puzzleCorpus'
import { PuzzlePlayer, reportSessionFailure, type BoardButtons, type PlayerSource, type SessionFailure } from './PuzzlePlayer'
import { PuzzleRequestError, requestPuzzleHint, revealPuzzle, submitPuzzleMove, type PuzzleCompletion } from './puzzles'
import puzzleStyles from './PuzzleTraining.module.css'
import { StartingBoard } from './StartingBoard'
import { optionsFor, readChoice, saveChoice, type Option, type TacticChoice, type TacticOptions } from './tacticChoice'
import { tacticText } from './tacticNames'
import { formatCount } from './puzzleViews'
import {
  drawTacticSet,
  loadTacticSet,
  loadTacticSizes,
  nextTacticPuzzle,
  TACTIC_ORDERS,
  type TacticOrder,
  type TacticSetChoice,
  type TacticSetState,
} from './tacticsApi'
import { TacticPicker } from './TacticPicker'
import styles from './TacticalRecognition.module.css'

/** Every read of the page starts with this key, so a reload refreshes them all. */
const TACTICS_QUERY = ['tactics'] as const

function setQuery(chosen: TacticSetChoice | undefined) {
  return [...TACTICS_QUERY, 'set', chosen ?? null] as const
}

/** Reads with `request` under `queryKey`, or nothing yet while there is no request. */
function useLoad<T>(
  queryKey: readonly unknown[],
  request: ((signal: AbortSignal) => Promise<T>) | null,
  onSessionFailure: (failure: SessionFailure) => void,
) {
  const query = useQuery({ queryKey, queryFn: request === null ? skipToken : ({ signal }) => request(signal) })
  useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, false)
  return { data: view.kind === 'ready' ? view.data : undefined, failed: view.kind === 'error' }
}

export function TacticalRecognition({ onSessionFailure }: { onSessionFailure: (failure: SessionFailure) => void }) {
  const [choice, setChoice] = useState(readChoice)
  /** A new set begins at its first puzzle, so the player starts afresh with it. */
  const [draws, setDraws] = useState(0)
  const [startHost, setStartHost] = useState<HTMLDivElement | null>(null)
  const queryClient = useQueryClient()
  const reload = () => void queryClient.invalidateQueries({ queryKey: TACTICS_QUERY })

  const sizes = useLoad([...TACTICS_QUERY, 'sizes'], loadTacticSizes, onSessionFailure)
  // The rating only picks the first step, so the page works without it. One try is enough: a failed read is
  // pending again whenever the settings below ask once more, and the page must not go back to loading then.
  const corpus = useQuery({ queryKey: CORPUS_QUERY, queryFn: ({ signal }) => requestCorpusStatus(signal) })
  const rating = featureRating(corpus.data, 'tactic_patterns')?.rating ?? corpus.data?.level.rating
  const options = sizes.data === undefined || !corpus.isFetched ? undefined : optionsFor(sizes.data, choice, rating)
  const chosen = options?.chosen
  const set = useLoad(setQuery(chosen), chosen === undefined ? null : (signal) => loadTacticSet(chosen, signal), onSessionFailure)
  const failed = sizes.failed || set.failed

  const choose = (change: Partial<TacticChoice>) => {
    const next = { ...choice, ...chosen, ...change }
    setChoice(next)
    saveChoice(next)
  }
  const newSet = (of: TacticSetChoice, present: TacticSetState | null): NewSet => ({
    set: present,
    draw: () => drawTacticSet(of),
    onDrawn: () => {
      void queryClient.invalidateQueries({ queryKey: setQuery(of) }).then(() => setDraws(draws + 1))
    },
    onSessionFailure,
  })
  const buttons = (newSet: NewSet | null): BoardButtons => (board) => (
    <Buttons {...board} newSet={newSet} onRatingReady={reload} />
  )
  return (
    <div className={styles.page}>
      <CornerLink href={THINKING_HOME} label="Back to Practice dashboard" />
      <h2 className={puzzleStyles.visuallyHidden}>The board</h2>
      <BoardWithChoices label="Tactical recognition" startRef={setStartHost} choices={(
        <>
          {options === null && (
            <p className={puzzleStyles.muted}>
              No puzzles at these ratings yet. They come with the Lichess Puzzle database, which Settings imports.
            </p>
          )}
          {options && <Choices options={options} onChoose={choose} />}
          {failed ? (
            <div className={puzzleStyles.inlineError} role="alert">
              <p>The tactics could not be loaded.</p>
              <button className={puzzleStyles.secondaryButton} type="button" onClick={reload}>Try again</button>
            </div>
          ) : options === undefined && <p role="status">Loading the tactics…</p>}
          {options && <Notes options={options} set={set.data} />}
        </>
      )}>
        {chosen !== undefined && set.data !== undefined ? (
          <SetPlayer key={`${Object.values(chosen).join('/')}/${draws}`} chosen={chosen} set={set.data} startHost={startHost}
            buttons={buttons(newSet(chosen, set.data))}
            cancel={<CancelSet newSet={newSet(chosen, set.data)} />}
            onStarted={(started) => {
              // Keeps this choice for the next visit, and the page in step with the puzzle that was started.
              choose({})
              queryClient.setQueryData<TacticSetState | null>(setQuery(chosen), started)
            }}
            onChanged={() => queryClient.invalidateQueries({ queryKey: setQuery(chosen) })}
            onSessionFailure={onSessionFailure} />
        ) : <NoPuzzle buttons={buttons(null)} />}
      </BoardWithChoices>
    </div>
  )
}

/** The board while there is nothing to play yet; its settings still work, as the rating may be the reason. */
function NoPuzzle({ buttons }: { buttons: BoardButtons }) {
  const [within, setWithin] = useState<HTMLDivElement | null>(null)
  return (
    <BoardBesideChoices board={<StartingBoard />} info={null} controls={(
      <div ref={setWithin} className={puzzleStyles.boardButtons}>
        <IdleBoardControls>{buttons({ within, onFlip: null })}</IdleBoardControls>
      </div>
    )} />
  )
}

/** A choice's box, and beside it how many puzzles are left after it. */
function Field({ label, puzzles, children }: { label: string; puzzles: number; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
      <Amount puzzles={puzzles} />
    </div>
  )
}

function Amount({ puzzles }: { puzzles: number }) {
  return <p className={styles.amount}>{formatCount(puzzles)} {puzzles === 1 ? 'puzzle' : 'puzzles'}</p>
}

const ORDER_NAMES: Record<TacticOrder, string> = { rating: 'Easiest first', pieces: 'Fewest pieces first', random: 'Random' }

/** What each order does with a set. */
const ORDER_NOTES: Record<TacticOrder, string> = {
  rating: 'the lowest rating first.',
  pieces: 'few pieces first, then more, and at the end crowded boards with more moves to find.',
  random: 'in no order.',
}

function Orders({ chosen, onChoose }: { chosen: TacticOrder; onChoose: (order: TacticOrder) => void }) {
  const id = useId()
  return (
    <div className={styles.field}>
      <span id={id}>Order of the puzzles</span>
      <div className={styles.orders} role="group" aria-labelledby={id}>
        {TACTIC_ORDERS.map((order) => (
          <button key={order} type="button" aria-pressed={order === chosen} onClick={() => onChoose(order)}>
            {ORDER_NAMES[order]}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Says why an option cannot be chosen. */
function optionText({ name, enough }: Option) {
  return enough ? name : `${name}, too few puzzles`
}

function Choices({ options, onChoose }: { options: TacticOptions; onChoose: (change: Partial<TacticChoice>) => void }) {
  const { chosen, puzzles, tactics, bands, first, second } = options
  const text = tacticText(chosen.tactic)
  return (
    <>
      <TacticPicker entries={tactics} chosen={chosen.tactic} amount={<Amount puzzles={puzzles.tactic} />}
        onChoose={(tactic) => { if (tactic !== chosen.tactic) onChoose({ tactic, first: null, second: null }) }} />
      <Choice label={text.first.label} puzzles={puzzles.first} values={first} chosen={chosen.first} onChoose={(value) => onChoose({ first: value })} />
      {second !== null && text.second !== null && (
        <Choice label={text.second.label} puzzles={puzzles.second} values={second} chosen={chosen.second} onChoose={(value) => onChoose({ second: value })} />
      )}
      <Field label="Rating" puzzles={puzzles.second}>
        {(id) => (
          <select id={id} value={chosen.band} onChange={(event) => onChoose({ band: event.target.value })}>
            {bands.map((entry) => (
              <option key={entry.value} value={entry.value} disabled={!entry.enough}>{optionText(entry)}</option>
            ))}
          </select>
        )}
      </Field>
      <Orders chosen={chosen.order} onChoose={(order) => onChoose({ order })} />
    </>
  )
}

function Choice({ label, puzzles, values, chosen, onChoose }: {
  label: string
  puzzles: number
  values: Option[]
  chosen: string | null
  onChoose: (value: string | null) => void
}) {
  return (
    <Field label={label} puzzles={puzzles}>
      {(id) => (
        <select id={id} value={chosen ?? ''} onChange={(event) => onChoose(event.target.value === '' ? null : event.target.value)}>
          <option value="">Mixed</option>
          {values.map((entry) => (
            <option key={entry.value} value={entry.value} disabled={!entry.enough}>{optionText(entry)}</option>
          ))}
        </select>
      )}
    </Field>
  )
}

/** What the tactic is, how a set goes, and how far the owner is in the present one. */
function Notes({ options, set }: { options: TacticOptions; set: TacticSetState | null | undefined }) {
  return (
    <div className={styles.notes}>
      <p>{tacticText(options.chosen.tactic).about}</p>
      <p>
        {options.puzzles.second > 20 ? 'Each set has 20 puzzles at random, ' : 'These puzzles all fit in one set, '}
        {ORDER_NOTES[options.chosen.order]}
      </p>
      {set && <p>Set {set.number}: {set.started} of {set.puzzles} played, {set.clean} solved without a mistake.</p>}
    </div>
  )
}

type NewSet = {
  set: TacticSetState | null
  draw: () => Promise<void>
  onDrawn: () => void
  onSessionFailure: (failure: SessionFailure) => void
}

/** The Explorer's buttons for this page: a new set, the board's side, and the settings. */
function Buttons({ within, onFlip, newSet, onRatingReady }: {
  within: HTMLElement | null
  onFlip: (() => void) | null
  newSet: NewSet | null
  onRatingReady: () => void
}) {
  const [box, setBox] = useState<'set' | 'settings' | null>(null)
  const id = useId()
  const toggle = (name: 'set' | 'settings') => setBox(box === name ? null : name)
  const opens = (name: 'set' | 'settings') => ({
    'aria-haspopup': 'dialog' as const, 'aria-expanded': box === name, 'aria-controls': box === name ? id : undefined,
  })
  const settings = <FeatureRating feature="tactic_patterns" name="Tactical recognition" onReady={onRatingReady} onChanged={onRatingReady} />
  const close = () => setBox(null)
  return (
    <>
      <BoardButton icon="restart" label="New set" disabled={newSet === null || newSet.set === null || newSet.set.started === 0}
        {...opens('set')} onClick={() => toggle('set')} />
      <BoardButton icon="flip" label="Flip board" disabled={onFlip === null} onClick={() => onFlip?.()} />
      <BoardButton icon="settings" label="Settings" {...opens('settings')} onClick={() => toggle('settings')} />
      {/* It stays on the page while the box is closed, to notice when the puzzles of a new rating are ready. */}
      {box !== 'settings' && <div hidden>{settings}</div>}
      {within !== null && box === 'settings' && createPortal(
        <Box id={id} label="Settings" within={within} onClose={close}>{settings}</Box>, within)}
      {within !== null && box === 'set' && newSet !== null && newSet.set !== null && createPortal(
        <Box id={id} label="New set" within={within} onClose={close}>
          <NewSetQuestion newSet={newSet} set={newSet.set} onClose={close} />
        </Box>, within)}
    </>
  )
}

/** Opens upwards from the buttons; Escape or a press elsewhere closes it. */
function Box({ id, label, within, onClose, children }: {
  id: string
  label: string
  within: HTMLElement
  onClose: () => void
  children: ReactNode
}) {
  const boxRef = useBoardPopover(id, within, onClose)
  return <section id={id} ref={boxRef} className={styles.box} role="dialog" aria-label={label} tabIndex={-1}>{children}</section>
}

/** Leaves the set from beside the puzzle's place, after a question: Start then waits with a new one. */
function CancelSet({ newSet }: { newSet: NewSet }) {
  const [asking, setAsking] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const { set } = newSet
  if (set === null || isFinished(set)) return null
  const close = () => {
    setAsking(false)
    buttonRef.current?.focus()
  }
  return (
    <>
      <button ref={buttonRef} className={puzzleStyles.smallButton} type="button" aria-expanded={asking}
        onClick={() => setAsking(!asking)}>
        Cancel
      </button>
      {asking && (
        <div className={styles.question} role="group" aria-label="Cancel the set"
          onKeyDown={(event) => { if (event.key === 'Escape') close() }}>
          <NewSetQuestion newSet={newSet} set={set} cancels onClose={close} />
        </div>
      )}
    </>
  )
}

function NewSetQuestion({ newSet, set, cancels = false, onClose }: {
  newSet: NewSet
  set: TacticSetState
  /** Worded as an end of this set, and opened at its safe answer. */
  cancels?: boolean
  onClose: () => void
}) {
  const keepRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (cancels) keepRef.current?.focus() }, [cancels])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const left = set.puzzles - set.started
  const draw = async () => {
    setBusy(true)
    setError(null)
    try {
      await newSet.draw()
    } catch (failure) {
      reportSessionFailure(failure, newSet.onSessionFailure)
      setBusy(false)
      setError(allMastered(failure) ? MASTERED : 'A new set could not be made. This one is unchanged; try again.')
      return
    }
    onClose()
    newSet.onDrawn()
  }
  return (
    <>
      <p>
        <strong>{cancels ? `Cancel set ${set.number}?` : `Leave set ${set.number} for a new one?`}</strong>{' '}
        {left > 0 && `The ${left === 1 ? 'puzzle' : `${left} puzzles`} you did not start can come again later. `}
        Your results and Training Lists stay.
      </p>
      <div className={puzzleStyles.playerActions}>
        <button className={puzzleStyles.primaryButton} type="button" disabled={busy} onClick={() => void draw()}>
          {cancels ? 'Cancel set' : 'New set'}
        </button>
        <button ref={keepRef} className={puzzleStyles.secondaryButton} type="button" disabled={busy} onClick={onClose}>
          Keep this set
        </button>
      </div>
      {error !== null && <p className={puzzleStyles.error} role="alert">{error}</p>}
    </>
  )
}

const MASTERED = 'You have mastered every puzzle here. Choose another piece, tactic or rating.'

function allMastered(failure: unknown) {
  return failure instanceof PuzzleRequestError && failure.code === 'no_puzzle_available'
}

function isFinished(set: TacticSetState | null) {
  return set !== null && set.started >= set.puzzles
}

/** The shared player for the choice's sets, waiting for Start. */
function SetPlayer({ chosen, set, startHost, cancel, buttons, onStarted, onChanged, onSessionFailure }: {
  chosen: TacticSetChoice
  set: TacticSetState | null
  startHost: HTMLElement | null
  cancel: ReactNode
  buttons: BoardButtons
  onStarted: (set: TacticSetState) => void
  /** The server's set is not the one shown any more. */
  onChanged: () => Promise<unknown>
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const finished = isFinished(set)
  const startNext = set === null || !finished ? null : `Start set ${set.number + 1}`
  const source: PlayerSource<PuzzleCompletion> = {
    key: Object.values(chosen).join('/'),
    startLabel: startNext ?? (set === null || set.started === 0 ? 'Start' : `Go on with puzzle ${set.started + 1} of ${set.puzzles}`),
    startHost,
    buttons,
    afterPlace: cancel,
    practice: false,
    nextLabel: startNext ?? 'Next puzzle',
    start: {
      kind: 'single',
      next: async () => {
        if (finished) {
          await drawTacticSet(chosen)
          await onChanged()
        }
        try {
          const next = await nextTacticPuzzle(chosen)
          onStarted(next.set)
          const { attempt } = next
          return {
            attemptId: attempt.attemptId,
            puzzleId: attempt.puzzleId,
            positionFen: attempt.positionFen,
            lastMove: attempt.setupMove,
            ownerMoves: attempt.ownerMoves,
            fastSolveLimitMillis: attempt.fastSolveLimitMillis,
            currentList: attempt.currentList,
            name: `Puzzle ${attempt.externalId}`,
            detail: `Lichess ${attempt.rating}`,
            discardable: false,
            fact: { label: `Set ${next.set.number}`, value: `${next.set.started} of ${next.set.puzzles}` },
          }
        } catch (failure) {
          // Another window finished the set.
          if (failure instanceof PuzzleRequestError && failure.code === 'ladder_complete') await onChanged()
          throw failure
        }
      },
    },
    emptyText: MASTERED,
    completeText: 'This set is finished.',
    move: async (attemptId, uci) => {
      const result = await submitPuzzleMove(attemptId, uci)
      if (result.outcome === 'solved') void onChanged()
      return result
    },
    hint: requestPuzzleHint,
    reveal: revealPuzzle,
    completionExtra: (completion) => (
      <>
        {finished && set !== null && (
          <p role="status"><strong>Set {set.number} is finished:</strong> {set.clean} of {set.puzzles} solved without a mistake.</p>
        )}
        <p className={puzzleStyles.muted}>The board stays open: keep moving pieces to explore. These moves are not checked or saved.</p>
        <a className={puzzleStyles.externalLink} href={completion.gameUrl} target="_blank" rel="noreferrer">
          Open the source game on Lichess
        </a>
      </>
    ),
  }
  return <PuzzlePlayer source={source} onSessionFailure={onSessionFailure} />
}
