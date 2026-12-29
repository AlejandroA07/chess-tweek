import { useEffect, useRef, useState, type Ref } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DashboardCards } from '../../shared/ui/DashboardCards'
import styles from './TacticPatterns.module.css'
import { PuzzlePlayer, reportSessionFailure, type PlayerAttempt, type PlayerSource, type SessionFailure } from './PuzzlePlayer'
import puzzleStyles from './PuzzleTraining.module.css'
import { isOneOf } from '../../shared/api/jsonChecks'
import { queryView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import {
  tacticBandRange,
  isTacticThemeKey,
  familyTheme,
  sectionOf,
  TACTIC_SECTIONS,
  loadTacticPatterns,
  loadTacticGroups,
  loadTacticSet,
  nextTacticPuzzle,
  restartTacticPackage,
  type TacticBandKey,
  type TacticFamilyKey,
  type TacticGroup,
  type TacticGroups,
  type TacticThemeKey,
  type TacticPackage,
  type TacticSection,
  type TacticSectionKey,
  type TacticSet,
  type TacticSetPackages,
} from './tacticPatternsApi'
import { tacticGroupText } from './tacticGroups'
import { themeDescription } from './puzzleThemes'
import { FeatureRating } from './FeatureRating'
import { formatCount } from './puzzleViews'
import { requestPuzzleHint, revealPuzzle, submitPuzzleMove, type PuzzleCompletion } from './puzzles'
import { TACTIC_PATTERNS, THINKING_HOME } from '../practice/trainingRoutes'

/** Tactic patterns (docs/specs/pattern-families.md): forks by the forking piece, pins by the pinning piece and what the pin does, skewers by the skewering piece and what it goes through, discovered attacks by the piece behind and whether it gives check, and one family for each other motif, advanced theme and named mate. */

/** Each family's name, and the start of the sentence on its page. */
const PIECE_FAMILIES: Record<Exclude<TacticFamilyKey, TacticThemeKey>, { name: string; about: string }> = {
  knight: { name: 'Knight forks', about: 'Every fork by a knight, whatever it hits and whatever comes before it.' },
  queen: { name: 'Queen forks', about: 'Every fork by a queen, whatever it hits and whatever comes before it.' },
  rook: { name: 'Rook forks', about: 'Every fork by a rook, whatever it hits and whatever comes before it.' },
  bishop: { name: 'Bishop forks', about: 'Every fork by a bishop, whatever it hits and whatever comes before it.' },
  pawn: { name: 'Pawn forks', about: 'Every fork by a pawn, whatever it hits and whatever comes before it.' },
  king: { name: 'King forks', about: 'Every fork by the king, whatever it hits and whatever comes before it.' },
  'rook-wins': { name: 'Rook pins that win the piece', about: 'Every pin by a rook that wins the pinned piece, which cannot get away.' },
  'rook-holds': { name: 'Rook pins that hold the piece', about: 'Every pin by a rook that holds the pinned piece, so it cannot take.' },
  'queen-wins': { name: 'Queen pins that win the piece', about: 'Every pin by a queen that wins the pinned piece, which cannot get away.' },
  'queen-holds': { name: 'Queen pins that hold the piece', about: 'Every pin by a queen that holds the pinned piece, so it cannot take.' },
  'bishop-wins': { name: 'Bishop pins that win the piece', about: 'Every pin by a bishop that wins the pinned piece, which cannot get away.' },
  'bishop-holds': { name: 'Bishop pins that hold the piece', about: 'Every pin by a bishop that holds the pinned piece, so it cannot take.' },
  'rook-king': { name: 'Rook skewers through the king', about: 'Every skewer by a rook that checks the king and wins the piece behind it.' },
  'rook-piece': { name: 'Rook skewers through another piece', about: 'Every skewer by a rook that attacks a valuable piece and wins the one behind it.' },
  'queen-king': { name: 'Queen skewers through the king', about: 'Every skewer by a queen that checks the king and wins the piece behind it.' },
  'queen-piece': { name: 'Queen skewers through another piece', about: 'Every skewer by a queen that attacks a valuable piece and wins the one behind it.' },
  'bishop-king': { name: 'Bishop skewers through the king', about: 'Every skewer by a bishop that checks the king and wins the piece behind it.' },
  'bishop-piece': { name: 'Bishop skewers through another piece', about: 'Every skewer by a bishop that attacks a valuable piece and wins the one behind it.' },
  'queen-attack': { name: 'Queen attacks opened by another piece', about: 'Every move that opens a queen’s line, so the queen behind it can take something next.' },
  'queen-check': { name: 'Queen checks uncovered by another piece', about: 'Every move that uncovers a check from the queen behind it.' },
  'rook-attack': { name: 'Rook attacks opened by another piece', about: 'Every move that opens a rook’s line, so the rook behind it can take something next.' },
  'rook-check': { name: 'Rook checks uncovered by another piece', about: 'Every move that uncovers a check from the rook behind it.' },
  'bishop-attack': { name: 'Bishop attacks opened by another piece', about: 'Every move that opens a bishop’s line, so the bishop behind it can take something next.' },
  'bishop-check': { name: 'Bishop checks uncovered by another piece', about: 'Every move that uncovers a check from the bishop behind it.' },
}

/** The families that are a whole Lichess theme, whose sentence is the theme's own. */
const THEME_NAMES: Record<TacticThemeKey, string> = {
  'advanced-pawn': 'Advanced pawn',
  'attacking-f-pawn': 'Attacking f2 or f7',
  'capturing-defender': 'Capturing the defender',
  'double-check': 'Double check',
  'exposed-king': 'Exposed king',
  'hanging-piece': 'Hanging piece',
  'kingside-attack': 'Kingside attack',
  'queenside-attack': 'Queenside attack',
  sacrifice: 'Sacrifice',
  'trapped-piece': 'Trapped piece',
  attraction: 'Attraction',
  clearance: 'Clearance',
  'collinear-move': 'Collinear move',
  'defensive-move': 'Defensive move',
  deflection: 'Deflection',
  'discovered-check': 'Discovered check',
  interference: 'Interference',
  intermezzo: 'Intermezzo',
  'quiet-move': 'Quiet move',
  'x-ray-attack': 'X-ray attack',
  zugzwang: 'Zugzwang',
  'anastasia-mate': 'Anastasia’s mate',
  'arabian-mate': 'Arabian mate',
  'back-rank-mate': 'Back rank mate',
  'balestra-mate': 'Balestra mate',
  'blind-swine-mate': 'Blind swine mate',
  'boden-mate': 'Boden’s mate',
  'corner-mate': 'Corner mate',
  'double-bishop-mate': 'Double bishop mate',
  'dovetail-mate': 'Dovetail mate',
  'epaulette-mate': 'Epaulette mate',
  'hook-mate': 'Hook mate',
  'kill-box-mate': 'Kill box mate',
  'morphys-mate': 'Morphy’s mate',
  'opera-mate': 'Opera mate',
  'pillsburys-mate': 'Pillsbury’s mate',
  'smothered-mate': 'Smothered mate',
  'swallowstail-mate': 'Swallow tail mate',
  'triangle-mate': 'Triangle mate',
  'vukovic-mate': 'Vukovic mate',
}

/** A family's name, its puzzles in a sentence, and the start of the text on its page. */
function describeFamily(family: TacticFamilyKey) {
  if (isTacticThemeKey(family)) {
    const name = THEME_NAMES[family]
    return { name, puzzles: `puzzles of “${name}”`, about: themeDescription(familyTheme(family)) }
  }
  const { name, about } = PIECE_FAMILIES[family]
  return { name, puzzles: name.toLowerCase(), about }
}

/** The page of one family or group, or of one of its packages. */
function tacticSetHref({ family, group }: TacticSet, band?: TacticBandKey) {
  return [TACTIC_PATTERNS, family, group, band].filter((part) => part !== undefined).join('/')
}

/** A family's or group's name, its puzzles in a sentence, and the start of the text on its page. */
function describeSet({ family, group }: TacticSet) {
  const text = group === undefined ? null : tacticGroupText(family, group)
  if (text === null) return describeFamily(family)
  return {
    name: text.name,
    puzzles: `puzzles of “${text.name}”`,
    about: text.moves ?? 'Every puzzle with this pattern, whatever comes before it.',
  }
}

/** The page one step up: Tactic patterns for a family, the family for a group. */
function backFrom({ family, group }: TacticSet) {
  return group === undefined
    ? { href: TACTIC_PATTERNS, label: 'Back to Tactic patterns' }
    : { href: tacticSetHref({ family }), label: `Back to ${describeFamily(family).name}` }
}

/** The band as the owner reads it, such as "1500–1699". */
function bandText(entry: { low: number; high: number }) {
  return `${entry.low}–${entry.high - 1}`
}

/** Every package's band and size on one line. */
function packagesText(packages: TacticPackage[]) {
  return packages.map((entry) => `${bandText(entry)} ${formatCount(entry.puzzles)}`).join(' · ')
}

type Load<T> = { kind: 'loading' } | { kind: 'ready'; data: T } | { kind: 'failed' }

/** Every Tactic patterns read starts with this key, so a reload refreshes them all. */
const TACTIC_PATTERNS_QUERY = ['tactic-patterns'] as const

/**
 * Loads with `request` under `queryKey`; `reload` asks again for every Tactic patterns read and keeps
 * what is shown meanwhile. A failure shows as failed, after a lost session is handed to the shell.
 */
function useLoad<T>(
  queryKey: readonly unknown[],
  request: (signal: AbortSignal) => Promise<T>,
  onSessionFailure: (failure: SessionFailure) => void,
) {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey, queryFn: ({ signal }) => request(signal) })
  useReadFailure(query, reportSessionFailure, onSessionFailure, ignoreFailure)
  const view = queryView(query, false)
  const state: Load<T> = view.kind === 'error' ? { kind: 'failed' } : view
  const reload = () => void queryClient.invalidateQueries({ queryKey: TACTIC_PATTERNS_QUERY })
  return { state, reload }
}

function useSet({ family, group }: TacticSet, onSessionFailure: (failure: SessionFailure) => void) {
  return useLoad<TacticSetPackages>(
    [...TACTIC_PATTERNS_QUERY, 'packages', family, group ?? null],
    (signal) => loadTacticSet({ family, group }, signal),
    onSessionFailure,
  )
}

/** A loading line that keeps the way back. */
function Loading({ text, back }: { text: string; back: { href: string; label: string } }) {
  return <div className={styles.page}>
    <Link className={puzzleStyles.backLink} to={routePath(back.href)}>← {back.label}</Link>
    <p role="status">{text}</p>
  </div>
}

function LoadFailure({ what, onRetry, back }: { what: string; onRetry: () => void; back: { href: string; label: string } }) {
  return <div className={styles.notice} role="alert">
    <p>{what} could not be loaded.</p>
    <div className={puzzleStyles.actions}>
      <button className={puzzleStyles.secondaryButton} type="button" onClick={onRetry}>Try again</button>
      <Link className={puzzleStyles.backLink} to={routePath(back.href)}>{back.label}</Link>
    </div>
  </div>
}

/** Goes to a section of the long page. The address holds the route, so it cannot also hold a place on the page. */
function showSection(section: TacticSectionKey) {
  const heading = document.getElementById(`tactic-${section}`)
  heading?.scrollIntoView()
  heading?.focus({ preventScroll: true })
}

/** The Tactic patterns page: a section per motif, one each for the other motifs, the advanced themes and the named mates, with one card per family, largest first. */
export function TacticPatternsHome({ onSessionFailure }: { onSessionFailure: (failure: SessionFailure) => void }) {
  const { state, reload } = useLoad<TacticSection[]>([...TACTIC_PATTERNS_QUERY, 'list'], loadTacticPatterns, onSessionFailure)
  const back = { href: THINKING_HOME, label: 'Back to Practice dashboard' }
  return <div className={styles.page}>
    <Link className={puzzleStyles.backLink} to={routePath(back.href)}>← {back.label}</Link>
    {state.kind === 'loading' && <p role="status">Loading the tactic patterns…</p>}
    {state.kind === 'failed' && <LoadFailure what="Tactic patterns" onRetry={reload} back={back} />}
    {state.kind === 'ready' && state.data.length === 0 && <p className={puzzleStyles.muted}>
      No tactic patterns yet. They appear after the Lichess Puzzle database is imported in Settings.
    </p>}
    {state.kind === 'ready' && <FeatureRating feature="tactic_patterns" name="Tactic patterns" onReady={reload} />}
    {state.kind === 'ready' && state.data.length > 1 && <nav className={styles.jump} aria-label="Sections">
      {state.data.map(({ section }) => <button key={section} type="button" onClick={() => showSection(section)}>
        {TACTIC_SECTIONS[section].title}
      </button>)}
    </nav>}
    {state.kind === 'ready' && state.data.map(({ section, families }) => <section key={section} className={styles.motif}
      aria-labelledby={`tactic-${section}`}>
      <h2 id={`tactic-${section}`} tabIndex={-1}>{TACTIC_SECTIONS[section].title}</h2>
      <DashboardCards label={TACTIC_SECTIONS[section].title} cards={families.map((family) => ({
        title: describeFamily(family.key).name,
        detail: packagesText(family.packages),
        href: tacticSetHref({ family: family.key }),
        status: { kind: 'ready', text: `${formatCount(family.puzzles)} puzzles` },
      }))} />
    </section>)}
  </div>
}

/** How finely a family is split (decision 14): not at all, by target, or by exact moves. */
const ALIKE = ['family', 'target', 'exact'] as const
type Alike = (typeof ALIKE)[number]
const ALIKE_STORAGE = 'chess-tweek.tactic-patterns.alike'

function readAlike(): Alike {
  try {
    const saved = localStorage.getItem(ALIKE_STORAGE)
    return isOneOf(saved, ALIKE) ? saved : 'family'
  } catch {
    return 'family'
  }
}

function saveAlike(alike: Alike) {
  try {
    localStorage.setItem(ALIKE_STORAGE, alike)
  } catch {
    // The choice then lasts for this page only.
  }
}

/** The middle level's name: a family that is a whole theme splits by the pieces in it. */
function byTarget(family: TacticFamilyKey) {
  return isTacticThemeKey(family) ? 'By pieces' : 'By target'
}

function groupsText(count: number) {
  return `${formatCount(count)} ${count === 1 ? 'group' : 'groups'}`
}

/** One family or group: a package card per shown band, or a family's groups when the owner chose them. */
export function TacticFamilyPage({ family, group, onSessionFailure }: TacticSet & {
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const set = { family, group }
  const { state, reload } = useSet(set, onSessionFailure)
  const [chosen, setChosen] = useState(readAlike)
  const back = backFrom(set)
  const { name, about } = describeSet(set)
  if (state.kind === 'loading') return <Loading text="Loading the family…" back={back} />
  if (state.kind === 'failed') return <LoadFailure what="The family" onRetry={reload} back={back} />
  const counts = { family: 1, target: state.data.targetGroups, exact: state.data.exactGroups }
  // A level without a group here shows the whole family; the choice stays for the other families.
  const alike = counts[chosen] > 0 ? chosen : 'family'
  const choose = (next: Alike) => {
    setChosen(next)
    saveAlike(next)
  }
  return <div className={styles.page}>
    <Link className={puzzleStyles.backLink} to={routePath(back.href)}>← {back.label}</Link>
    <section className={styles.family} aria-labelledby="tactic-family-title">
      <h2 id="tactic-family-title">{name}</h2>
      <p className={puzzleStyles.muted}>
        {about} Each package starts with the fewest pieces on the board.
      </p>
    </section>
    {counts.target > 0 && <div className={styles.alike} role="group" aria-labelledby="tactic-alike">
      <p id="tactic-alike">How alike</p>
      <button type="button" aria-pressed={alike === 'family'} onClick={() => choose('family')}>All together</button>
      <button type="button" aria-pressed={alike === 'target'} onClick={() => choose('target')}>
        {byTarget(family)} <span>{groupsText(counts.target)}</span>
      </button>
      <button type="button" aria-pressed={alike === 'exact'} disabled={counts.exact === 0}
        onClick={() => choose('exact')}>
        By exact moves <span>{groupsText(counts.exact)}</span>
      </button>
    </div>}
    {alike === 'family'
      ? <div className={styles.packages}>
        {state.data.packages.map((entry) => <PackageCard key={entry.key} set={set} entry={entry}
          onRestarted={reload} onSessionFailure={onSessionFailure} />)}
      </div>
      : <Groups key={alike} family={family} alike={alike} onSessionFailure={onSessionFailure} />}
  </div>
}

/** How many groups the list shows at first, and adds each time. */
const GROUPS_SHOWN = 30

/** A family's groups at one level, largest first, each a link to its packages. */
function Groups({ family, alike, onSessionFailure }: {
  family: TacticFamilyKey
  alike: 'target' | 'exact'
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const { state, reload } = useLoad<TacticGroups>(
    [...TACTIC_PATTERNS_QUERY, 'groups', family], (signal) => loadTacticGroups(family, signal), onSessionFailure)
  const [shown, setShown] = useState(GROUPS_SHOWN)
  const firstNewRef = useRef<HTMLAnchorElement>(null)

  // Show more can go away with the last groups, so focus moves to the first group it added.
  useEffect(() => {
    if (shown > GROUPS_SHOWN) firstNewRef.current?.focus()
  }, [shown])

  if (state.kind === 'loading') return <p role="status">Loading the groups…</p>
  if (state.kind === 'failed') {
    return <LoadFailure what="The groups" onRetry={reload} back={backFrom({ family })} />
  }
  const groups = alike === 'target' ? state.data.targets : state.data.exact
  return <div className={styles.groups}>
    <p className={puzzleStyles.muted}>Largest first. A package needs at least 10 puzzles to be shown.</p>
    <ul aria-label={`Groups ${(alike === 'target' ? byTarget(family) : 'By exact moves').toLowerCase()}`}>
      {groups.slice(0, shown).map((entry, index) => <GroupRow key={entry.key} family={family} entry={entry}
        linkRef={index === shown - GROUPS_SHOWN ? firstNewRef : undefined} />)}
    </ul>
    {groups.length > shown && <div className={puzzleStyles.actions}>
      <button className={puzzleStyles.secondaryButton} type="button" onClick={() => setShown(shown + GROUPS_SHOWN)}>
        Show more ({formatCount(groups.length - shown)} left)
      </button>
    </div>}
  </div>
}

function GroupRow({ family, entry, linkRef }: {
  family: TacticFamilyKey
  entry: TacticGroup
  linkRef: Ref<HTMLAnchorElement> | undefined
}) {
  const text = tacticGroupText(family, entry.key)
  // A key this page cannot read has no page either.
  if (text === null) return null
  return <li>
    <Link ref={linkRef} to={routePath(tacticSetHref({ family, group: entry.key }))}>
      <strong>{text.name}</strong>
      {text.moves !== null && <>{' '}<span>{text.moves}</span></>}
    </Link>
    <p className={puzzleStyles.muted}>{formatCount(entry.puzzles)} puzzles: {packagesText(entry.packages)}</p>
  </li>
}

function PackageCard({ set, entry, onRestarted, onSessionFailure }: {
  set: TacticSet
  entry: TacticPackage
  onRestarted: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const band = bandText(entry)
  const name = `${band} ${describeSet(set).puzzles}`
  const id = `tactic-package-${entry.key}`
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const restartRef = useRef<HTMLButtonElement>(null)
  const playRef = useRef<HTMLAnchorElement>(null)
  const wasConfirming = useRef(false)
  const restarted = useRef(false)
  const started = entry.place !== null

  useEffect(() => {
    if (confirming) keepRef.current?.focus()
    else if (wasConfirming.current && !restarted.current) restartRef.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  // After a restart the Restart button is gone, so focus moves to Start once the package reloads.
  useEffect(() => {
    if (restarted.current && !started) {
      restarted.current = false
      playRef.current?.focus()
    }
  }, [started])

  const restart = async () => {
    setBusy(true)
    setError(null)
    try {
      await restartTacticPackage(set, entry.key)
      restarted.current = true
      setConfirming(false)
      // The confirmation is gone; focus waits on the package's heading until Start comes back.
      headingRef.current?.focus()
      onRestarted()
    } catch (requestError) {
      reportSessionFailure(requestError, onSessionFailure)
      setConfirming(false)
      setError('The package could not be restarted. Your place is unchanged; try again.')
    } finally {
      setBusy(false)
    }
  }

  return <section className={puzzleStyles.module} aria-labelledby={`${id}-title`}>
    <p className={puzzleStyles.eyebrow}>Fewest pieces first</p>
    <h3 ref={headingRef} id={`${id}-title`} tabIndex={-1}>{band} <span className={puzzleStyles.count}>{formatCount(entry.puzzles)}</span></h3>
    <p className={puzzleStyles.muted}>
      {entry.place === null
        ? 'Not started.'
        : `At puzzle ${formatCount(entry.place.presented)} of ${formatCount(entry.puzzles)}. Last rating ${entry.place.lastRating}.`}
    </p>
    {confirming ? (
      <div className={puzzleStyles.confirm} role="group" aria-labelledby={`${id}-confirm`}>
        <p id={`${id}-confirm`}>
          <strong>Restart the {name}?</strong> The package starts again from its first puzzle. Only your place is
          forgotten; your Training Lists are unchanged.
        </p>
        <div className={puzzleStyles.actions}>
          <button ref={keepRef} className={puzzleStyles.secondaryButton} type="button" disabled={busy}
            onClick={() => setConfirming(false)}>Keep my place</button>
          <button className={puzzleStyles.dangerButton} type="button" disabled={busy} onClick={() => void restart()}>
            Restart package
          </button>
        </div>
      </div>
    ) : (
      <div className={puzzleStyles.actions}>
        <Link ref={playRef} className={puzzleStyles.primaryLink} to={routePath(tacticSetHref(set, entry.key))}
          aria-label={`${started ? 'Continue' : 'Start'} the ${name}`}>
          {started ? 'Continue' : 'Start'}
        </Link>
        {started && <button ref={restartRef} className={puzzleStyles.textButton} type="button"
          aria-label={`Restart the ${name}`} onClick={() => setConfirming(true)}>Restart</button>}
      </div>
    )}
    {error !== null && <p className={puzzleStyles.error} role="alert">{error}</p>}
  </section>
}

/** Plays one package with the shared Puzzle player, its place beside the board. */
export function TacticFamilyPlayer({ family, group, band, onSessionFailure }: TacticSet & {
  band: TacticBandKey
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const set = { family, group }
  const { state, reload } = useSet(set, onSessionFailure)
  const { name } = describeSet(set)
  const back = { href: tacticSetHref(set), label: `Back to ${name}` }
  if (state.kind === 'loading') return <Loading text="Loading the puzzles…" back={back} />
  if (state.kind === 'failed') return <LoadFailure what="The puzzles" onRetry={reload} back={back} />
  const entry = state.data.packages.find((candidate) => candidate.key === band)
  const range = bandText(tacticBandRange(band))
  const ended = `No puzzle is left after your place in this package. Restart it from ${name} to play it again.`
  const player: PlayerSource<PuzzleCompletion> = {
    key: tacticSetHref(set, band),
    back,
    eyebrow: `Tactic patterns · ${range}`,
    title: name,
    description: 'Fewest pieces on the board first, then the shorter solution, then the lower rating. Every attempt counts in your Training Lists.',
    practice: false,
    nextLabel: `Next ${TACTIC_SECTIONS[sectionOf(family)].one}`,
    start: {
      kind: 'single',
      next: async (): Promise<PlayerAttempt> => {
        const step = await nextTacticPuzzle(set, band)
        const attempt = step.attempt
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
          fact: {
            label: 'Package',
            value: entry === undefined
              ? `Puzzle ${formatCount(step.place.presented)}`
              : `Puzzle ${formatCount(step.place.presented)} of ${formatCount(entry.puzzles)}`,
          },
        }
      },
    },
    emptyText: ended,
    completeText: ended,
    endAction: back,
    move: submitPuzzleMove,
    hint: requestPuzzleHint,
    reveal: revealPuzzle,
    completionExtra: (completion) => <>
      <p className={puzzleStyles.muted}>The board stays open: keep moving pieces to explore. These moves are not checked or saved.</p>
      <div className={puzzleStyles.actions}>
        <Link className={puzzleStyles.backLink} to={routePath(back.href)}>{back.label}</Link>
        <a className={puzzleStyles.externalLink} href={completion.gameUrl} target="_blank" rel="noreferrer">
          Open the source game on Lichess
        </a>
      </div>
    </>,
  }
  return <PuzzlePlayer source={player} onSessionFailure={onSessionFailure} />
}
