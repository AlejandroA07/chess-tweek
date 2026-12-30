// Tactic patterns on one screen: what to practise to the left of the board, and the puzzle to its
// right (docs/specs/pattern-families.md, "The Tactic patterns page").
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { BoardBesideChoices, BoardWithChoices } from '../../shared/ui/BoardLayout'
import { CornerLink } from '../../shared/ui/CornerLink'
import { THINKING_HOME } from '../practice/trainingRoutes'
import { FeatureRating } from './FeatureRating'
import { CORPUS_QUERY, featureRating, requestCorpusStatus } from './puzzleCorpus'
import { PuzzlePlayer, reportSessionFailure, type PlayerSource, type SessionFailure } from './PuzzlePlayer'
import { requestPuzzleHint, revealPuzzle, submitPuzzleMove, type PuzzleCompletion } from './puzzles'
import puzzleStyles from './PuzzleTraining.module.css'
import { formatCount } from './puzzleViews'
import { StartingBoard } from './StartingBoard'
import { familyOf, packageOf, readChoice, saveChoice, type Alike, type TacticChoice } from './tacticChoice'
import { tacticGroupText } from './tacticGroups'
import { describeFamily, describeSet } from './tacticNames'
import {
  isTacticThemeKey,
  loadTacticGroups,
  loadTacticPatterns,
  loadTacticSet,
  nextTacticPuzzle,
  restartTacticPackage,
  sectionOf,
  TACTIC_SECTIONS,
  type TacticFamily,
  type TacticFamilyKey,
  type TacticGroup,
  type TacticPackage,
  type TacticPlace,
  type TacticSection,
  type TacticSet,
  type TacticSetPackages,
} from './tacticPatternsApi'
import { TacticPicker, type PickerSection } from './TacticPicker'
import styles from './TacticPatterns.module.css'

/** Every Tactic patterns read starts with this key, so a reload refreshes them all. */
const TACTIC_PATTERNS_QUERY = ['tactic-patterns'] as const

function setQuery(set: TacticSet | null) {
  return [...TACTIC_PATTERNS_QUERY, 'packages', set?.family ?? null, set?.group ?? null] as const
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

export function TacticPatterns({ address, onSessionFailure }: {
  /** What an address of one tactic or package asks for, in place of the last choice. */
  address: TacticChoice | null
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [choice, setChoice] = useState(() => address ?? readChoice())
  /** A restarted package begins at its first puzzle again, so the player starts afresh with it. */
  const [restarts, setRestarts] = useState(0)
  const queryClient = useQueryClient()
  const reload = () => void queryClient.invalidateQueries({ queryKey: TACTIC_PATTERNS_QUERY })

  const list = useLoad([...TACTIC_PATTERNS_QUERY, 'list'], loadTacticPatterns, onSessionFailure)
  // The rating only picks the first package, so the page works without it.
  const corpus = useQuery({ queryKey: CORPUS_QUERY, queryFn: ({ signal }) => requestCorpusStatus(signal) })
  const rating = featureRating(corpus.data, 'tactic_patterns')?.rating ?? corpus.data?.level.rating
  const family = list.data === undefined ? undefined : familyOf(list.data, choice.family)

  const wholeSet: TacticSet | null = family === undefined ? null : { family: family.key }
  const whole = useLoad(setQuery(wholeSet), wholeSet && ((signal) => loadTacticSet(wholeSet, signal)), onSessionFailure)
  // A level without a group here shows the whole family; the choice stays for the other families.
  const alike = whole.data !== undefined && groupCount(whole.data, choice.alike) > 0 ? choice.alike : 'family'
  const groupsRead = useLoad([...TACTIC_PATTERNS_QUERY, 'groups', family?.key ?? null],
    family === undefined || alike === 'family' ? null : (signal) => loadTacticGroups(family.key, signal), onSessionFailure)
  const groups = alike === 'family' || groupsRead.data === undefined ? null
    : alike === 'target' ? groupsRead.data.targets : groupsRead.data.exact
  const group = groups === null ? undefined : groups.find(({ key }) => key === choice.group) ?? groups[0]

  const groupSet: TacticSet | null = family === undefined || group === undefined ? null : { family: family.key, group: group.key }
  const grouped = useLoad(setQuery(groupSet), groupSet && ((signal) => loadTacticSet(groupSet, signal)), onSessionFailure)
  const set = alike === 'family' ? wholeSet : groupSet
  const packages = (alike === 'family' ? whole : grouped).data?.packages
  const chosen = packages === undefined || corpus.isPending ? undefined : packageOf(packages, choice.band, rating)
  const failed = list.failed || whole.failed || groupsRead.failed || grouped.failed

  const choose = (change: Partial<TacticChoice>) => {
    // The level stays as it was chosen, also where this family has no group at it.
    const next = { ...choice, family: family?.key ?? null, group: group?.key ?? null, band: chosen?.key ?? choice.band, ...change }
    setChoice(next)
    saveChoice(next)
  }
  /** Keeps this choice for the next visit, and the place on the page in step with the puzzle that was started. */
  const started = (played: TacticSet, band: string, place: TacticPlace) => {
    choose({})
    queryClient.setQueryData<TacticSetPackages>(setQuery(played), (before) => before && {
      ...before, packages: before.packages.map((entry) => entry.key === band ? { ...entry, place } : entry),
    })
  }
  const packageId = set === null || chosen === undefined ? '' : `${set.family}/${set.group ?? ''}/${chosen.key}`

  return (
    <div className={styles.page}>
      <CornerLink href={THINKING_HOME} label="Back to Practice dashboard" />
      <h2 className={puzzleStyles.visuallyHidden}>The board</h2>
      <BoardWithChoices label="Tactic patterns" choices={(
        <>
          {list.data?.length === 0 && (
            <p className={puzzleStyles.muted}>No tactic patterns yet. They appear after the Lichess Puzzle database is imported in Settings.</p>
          )}
          {list.data !== undefined && family !== undefined && (
            <>
              <FamilyPicker sections={list.data} family={family} onChoose={(key) => choose({ family: key, group: null })} />
              <RatingChoice packages={packages} chosen={chosen} onChoose={(band) => choose({ band })} />
              {whole.data !== undefined && whole.data.targetGroups > 0 && (
                <AlikeChoice family={family.key} packages={whole.data} alike={alike}
                  onChoose={(next) => choose({ alike: next, group: null })} />
              )}
              {groups !== null && group !== undefined && (
                <GroupPicker key={`${family.key}/${alike}`} family={family.key} groups={groups} group={group}
                  onChoose={(key) => choose({ group: key })} />
              )}
            </>
          )}
          {failed ? (
            <div className={puzzleStyles.inlineError} role="alert">
              <p>The tactic patterns could not be loaded.</p>
              <button className={puzzleStyles.secondaryButton} type="button" onClick={reload}>Try again</button>
            </div>
          ) : chosen === undefined && list.data?.length !== 0 && <p role="status">Loading the tactic patterns…</p>}
          {set !== null && chosen !== undefined && (
            <PackageNotes key={packageId} set={set} chosen={chosen} onSessionFailure={onSessionFailure}
              onRestarted={() => {
                setRestarts(restarts + 1)
                reload()
              }} />
          )}
          {list.data !== undefined && <Settings onReady={reload} />}
        </>
      )}>
        {set !== null && chosen !== undefined ? (
          <PackagePlayer key={`${packageId}/${restarts}`} set={set} chosen={chosen}
            onStarted={(place) => started(set, chosen.key, place)} onSessionFailure={onSessionFailure} />
        ) : <BoardBesideChoices board={<StartingBoard />} info={null} controls={null} />}
      </BoardWithChoices>
    </div>
  )
}

function groupCount(packages: TacticSetPackages, alike: Alike) {
  return alike === 'family' ? 1 : alike === 'target' ? packages.targetGroups : packages.exactGroups
}

function FamilyPicker({ sections, family, onChoose }: {
  sections: TacticSection[]
  family: TacticFamily
  onChoose: (family: TacticFamilyKey) => void
}) {
  const entry = ({ key, puzzles }: TacticFamily) => ({ key, name: describeFamily(key).name, count: formatCount(puzzles) })
  return (
    <TacticPicker label="Tactic" search="Search tactics" chosen={entry(family)} onChoose={onChoose}
      sections={sections.map(({ section, families }) => ({ title: TACTIC_SECTIONS[section].title, entries: families.map(entry) }))} />
  )
}

function GroupPicker({ family, groups, group, onChoose }: {
  family: TacticFamilyKey
  groups: TacticGroup[]
  group: TacticGroup
  onChoose: (group: string) => void
}) {
  // A key this page cannot read is not offered.
  const entries = groups.flatMap(({ key, puzzles }) => {
    const text = tacticGroupText(family, key)
    return text === null ? [] : [{ key, name: text.name, detail: text.moves ?? undefined, count: formatCount(puzzles) }]
  })
  const sections: PickerSection<string>[] = [{ title: null, entries }]
  const chosen = entries.find(({ key }) => key === group.key) ?? { key: group.key, name: group.key, count: '' }
  return <TacticPicker label="Group" search="Search groups" sections={sections} chosen={chosen} onChoose={onChoose} />
}

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return <div className={styles.field}><label htmlFor={id}>{label}</label>{children(id)}</div>
}

/** The band as the owner reads it, such as "1500–1699". */
function bandText(entry: { low: number; high: number }) {
  return `${entry.low}–${entry.high - 1}`
}

function RatingChoice({ packages, chosen, onChoose }: {
  packages: TacticPackage[] | undefined
  chosen: TacticPackage | undefined
  onChoose: (band: string) => void
}) {
  return (
    <Field label="Rating">
      {(id) => (
        <select id={id} disabled={chosen === undefined} value={chosen?.key ?? ''} onChange={(event) => onChoose(event.target.value)}>
          {chosen === undefined && <option value="">Loading…</option>}
          {chosen !== undefined && packages?.map((entry) => (
            <option key={entry.key} value={entry.key}>{bandText(entry)}, {formatCount(entry.puzzles)} puzzles</option>
          ))}
        </select>
      )}
    </Field>
  )
}

function AlikeChoice({ family, packages, alike, onChoose }: {
  family: TacticFamilyKey
  packages: TacticSetPackages
  alike: Alike
  onChoose: (alike: Alike) => void
}) {
  const levels = [
    { value: 'family', text: 'All together', count: null },
    // A family that is a whole theme splits by the pieces in it.
    { value: 'target', text: isTacticThemeKey(family) ? 'By pieces' : 'By target', count: packages.targetGroups },
    { value: 'exact', text: 'By exact moves', count: packages.exactGroups },
  ] as const
  return (
    <Field label="How alike">
      {(id) => (
        <select id={id} value={alike}
          onChange={(event) => onChoose(levels.find(({ value }) => value === event.target.value)?.value ?? 'family')}>
          {levels.map(({ value, text, count }) => (
            <option key={value} value={value} disabled={count === 0}>
              {count === null ? text : `${text}, ${formatCount(count)} ${count === 1 ? 'group' : 'groups'}`}
            </option>
          ))}
        </select>
      )}
    </Field>
  )
}

/** What the puzzles have in common, how far the owner is, and the way to begin again. */
function PackageNotes({ set, chosen, onRestarted, onSessionFailure }: {
  set: TacticSet
  chosen: TacticPackage
  onRestarted: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const placeRef = useRef<HTMLParagraphElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const wasConfirming = useRef(false)
  const { place } = chosen

  // The confirmation takes focus at its safest control, and gives it to the place it was about.
  useEffect(() => {
    if (confirming) keepRef.current?.focus()
    else if (wasConfirming.current) placeRef.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  const restart = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await restartTacticPackage(set, chosen.key)
      onRestarted()
    } catch (failure) {
      reportSessionFailure(failure, onSessionFailure)
      setFailed(true)
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }
  return (
    <div className={styles.notes}>
      <p>{describeSet(set).about} The fewest pieces on the board come first.</p>
      <p ref={placeRef} tabIndex={-1}>
        {place === null ? 'Not started.' : `At puzzle ${formatCount(place.presented)} of ${formatCount(chosen.puzzles)}.`}
      </p>
      {place !== null && !confirming && (
        <button className={puzzleStyles.textButton} type="button" onClick={() => setConfirming(true)}>
          Start again from the first puzzle
        </button>
      )}
      {confirming && (
        <div className={puzzleStyles.confirm} role="group" aria-label="Start again">
          <p>Only your place is forgotten. Your Training Lists stay as they are.</p>
          <div className={puzzleStyles.playerActions}>
            <button ref={keepRef} className={puzzleStyles.secondaryButton} type="button" disabled={busy}
              onClick={() => setConfirming(false)}>Keep my place</button>
            <button className={puzzleStyles.dangerButton} type="button" disabled={busy} onClick={() => void restart()}>Start again</button>
          </div>
        </div>
      )}
      {failed && <p className={puzzleStyles.error} role="alert">Your place could not be reset. It is unchanged; try again.</p>}
    </div>
  )
}

/** The rating this page trains at. It stays on the page while it is folded away, to notice when new puzzles are ready. */
function Settings({ onReady }: { onReady: () => void }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className={styles.settings}>
      <button className={puzzleStyles.textButton} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        Settings
      </button>
      <div id={id} hidden={!open}>
        <FeatureRating feature="tactic_patterns" name="Tactic patterns" onReady={onReady} />
      </div>
    </div>
  )
}

const ENDED = 'No puzzle is left after your place in this package. Choose another, or start this one again from the first puzzle.'

/** The shared player for one package, waiting for Start. */
function PackagePlayer({ set, chosen, onStarted, onSessionFailure }: {
  set: TacticSet
  chosen: TacticPackage
  onStarted: (place: TacticPlace) => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const source: PlayerSource<PuzzleCompletion> = {
    key: `${set.family}/${set.group ?? ''}/${chosen.key}`,
    startLabel: 'Start',
    practice: false,
    nextLabel: `Next ${TACTIC_SECTIONS[sectionOf(set.family)].one}`,
    start: {
      kind: 'single',
      next: async () => {
        const { attempt, place } = await nextTacticPuzzle(set, chosen.key)
        onStarted(place)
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
          fact: { label: 'Puzzle', value: `${formatCount(place.presented)} of ${formatCount(chosen.puzzles)}` },
        }
      },
    },
    emptyText: ENDED,
    completeText: ENDED,
    move: submitPuzzleMove,
    hint: requestPuzzleHint,
    reveal: revealPuzzle,
    completionExtra: (completion) => (
      <>
        <p className={puzzleStyles.muted}>The board stays open: keep moving pieces to explore. These moves are not checked or saved.</p>
        <a className={puzzleStyles.externalLink} href={completion.gameUrl} target="_blank" rel="noreferrer">
          Open the source game on Lichess
        </a>
      </>
    ),
  }
  return <PuzzlePlayer source={source} onSessionFailure={onSessionFailure} />
}
