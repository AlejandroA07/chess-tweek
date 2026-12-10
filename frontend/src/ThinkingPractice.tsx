import { GUIDED_GAME, GuidedGame } from './GuidedGame'
import { GuidedReasoning } from './GuidedReasoning'
import styles from './ThinkingPractice.module.css'
import { DashboardCards, connectedStatus } from './DashboardCards'
import { OPENINGS_PUZZLES, OpeningsPuzzlePlayer, OpeningsPuzzlesHome, OpeningsPuzzleVariation } from './OpeningsPuzzles'
import { isVariationKey, type OpeningsPuzzlePhase } from './openingsPuzzlesApi'
import { useDashboardStatus, type DashboardStatus } from './trainingDashboardStatus'
import { GuideCardScreen, ThinkingGuideHome } from './ThinkingGuide'
import { guideCard, THINKING_GUIDE, type GuideCardKey } from './guideCards'
import type { ConnectionState, SessionFailure } from './thinkingPracticeParts'

export type ThinkingRoute =
  | { kind: 'home' }
  | { kind: 'guided' }
  | { kind: 'openings'; variation: string | null; phase: OpeningsPuzzlePhase | null }
  | { kind: 'game'; gameId: number | null }
  | { kind: 'guide'; card: GuideCardKey | null }

export const THINKING_HOME = '#/training/thinking'
export const GUIDED = '#/training/thinking/guided'
export { OPENINGS_PUZZLES, THINKING_GUIDE }
/** Puzzle Loop's old address; Openings Puzzles replaced it (docs/planning/14-openings-puzzles.md). */
export const PUZZLE_LOOP = '#/training/thinking/loop'
/** The Grandmaster Thinking Method's old address; the Thinking Guide replaced it (docs/planning/15-thinking-guide.md). */
export const OLD_COURSE = '#/training'
const OLD_LESSON = /^#\/training\/lessons\/[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The address a retired Training address now opens, or null when the hash is not one. */
export function trainingRedirect(hash: string): string | null {
  if (hash === PUZZLE_LOOP) return OPENINGS_PUZZLES
  if (hash === OLD_COURSE || OLD_LESSON.test(hash)) return THINKING_GUIDE
  return null
}

/** Text matched literally inside a regular expression. */
function literal(text: string) {
  return text.replace(/[.*+?^$()|[\]{}\\/]/g, '\\$&')
}

/** A variation's page or one of its packages, below the Openings Puzzles page. */
const OPENINGS_PUZZLE_PAGE = new RegExp(`^${literal(OPENINGS_PUZZLES)}/([^/]{1,400})(?:/(opening|middlegame))?$`)

/** The Thinking Practice route for a hash, or null when the hash is not one. A retired address reads as its replacement. */
export function thinkingRoute(address: string): ThinkingRoute | null {
  const hash = trainingRedirect(address) ?? address
  if (hash === THINKING_HOME) return { kind: 'home' }
  if (hash === GUIDED) return { kind: 'guided' }
  if (hash === OPENINGS_PUZZLES) return { kind: 'openings', variation: null, phase: null }
  if (hash === GUIDED_GAME) return { kind: 'game', gameId: null }
  if (hash === THINKING_GUIDE) return { kind: 'guide', card: null }
  if (hash.startsWith(`${THINKING_GUIDE}/`)) {
    const card = guideCard(hash.slice(THINKING_GUIDE.length + 1))
    return card === null ? null : { kind: 'guide', card: card.key }
  }
  const openings = OPENINGS_PUZZLE_PAGE.exec(hash)
  if (openings !== null) {
    let variation: string
    try {
      variation = decodeURIComponent(openings[1])
    } catch {
      return null
    }
    if (!isVariationKey(variation)) return null
    return { kind: 'openings', variation, phase: (openings[2] as OpeningsPuzzlePhase | undefined) ?? null }
  }
  const saved = /^#\/training\/thinking\/game\/([1-9][0-9]{0,14})$/.exec(hash)
  return saved === null ? null : { kind: 'game', gameId: Number(saved[1]) }
}

export function ThinkingPractice({
  connectionState,
  route,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  route: ThinkingRoute
  onSessionFailure: SessionFailure
}) {
  if (route.kind === 'home') {
    return <PracticeHome connectionState={connectionState} onSessionFailure={onSessionFailure} />
  }
  if (route.kind === 'guided') {
    // Guided Reasoning practises the account's own Hard to Solve puzzles, so it needs the connection.
    if (connectionState !== 'connected') return <ConnectPanel connectionState={connectionState} route={route} />
    return <GuidedReasoning backHref={THINKING_HOME} onSessionFailure={onSessionFailure} />
  }
  if (route.kind === 'guide') {
    const card = route.card === null ? null : guideCard(route.card)
    if (card === null) return <ThinkingGuideHome connectionState={connectionState} onSessionFailure={onSessionFailure} />
    return <GuideCardScreen key={card.key} card={card} connectionState={connectionState} onSessionFailure={onSessionFailure} />
  }
  if (route.kind === 'openings') {
    // Openings Puzzles keeps progress for the connected account.
    if (connectionState !== 'connected') return <ConnectPanel connectionState={connectionState} route={route} />
    if (route.variation === null) return <OpeningsPuzzlesHome onSessionFailure={onSessionFailure} />
    if (route.phase === null) {
      return <OpeningsPuzzleVariation key={route.variation} variationKey={route.variation} onSessionFailure={onSessionFailure} />
    }
    return <OpeningsPuzzlePlayer key={`${route.variation}/${route.phase}`} variationKey={route.variation}
      phase={route.phase} onSessionFailure={onSessionFailure} />
  }
  return (
    <GuidedGame
      // A different saved game starts fresh.
      key={route.gameId ?? 'new'}
      connectionState={connectionState}
      gameId={route.gameId}
      onSessionFailure={onSessionFailure}
    />
  )
}

function ConnectPanel({ connectionState, route }: { connectionState: ConnectionState; route: ThinkingRoute }) {
  return (
    <section className={styles.panel} aria-live="polite">
      <p className={styles.eyebrow}>Training</p>
      <h2>
        {connectionState === 'checking' ? 'Checking your Lichess connection…' : `Connect Lichess to use ${modeName(route)}`}
      </h2>
      {connectionState !== 'checking' && (
        <p>
          {route.kind === 'openings'
            ? 'Openings Puzzles keeps your progress through each package for your connected account on this Mac.'
            : 'Guided Reasoning practises your own Hard to Solve puzzles, which are saved for your connected account on this Mac.'}
          {' '}Connect Lichess from Dashboard to start.
        </p>
      )}
    </section>
  )
}

function modeName(route: ThinkingRoute) {
  return route.kind === 'openings' ? 'Openings Puzzles' : route.kind === 'game' ? 'Guided Game' : 'Guided Reasoning'
}

/** The Training dashboard: one compact card per Training destination, all the same size, in menu order. */
const DASHBOARD_CARDS: { title: string; detail: string; href: string; status: keyof DashboardStatus }[] = [
  {
    title: 'Guided Game',
    detail: 'An untimed game against Stockfish at a rating you choose, with the routine before each of your moves and a review you can keep or retry.',
    href: GUIDED_GAME,
    status: 'game',
  },
  {
    title: 'Guided Reasoning',
    detail: 'Your hardest Own Puzzles, the ones you missed more than once or needed a hint for, with every question to ask before a move beside the board.',
    href: GUIDED,
    status: 'reasoning',
  },
  {
    title: 'Openings Puzzles',
    detail: 'Lichess puzzles from your London System and Caro-Kann Defense, by variation, in an Opening and a Middlegame package, with the variation\'s starting position beside the board.',
    href: OPENINGS_PUZZLES,
    status: 'openings',
  },
  {
    title: 'Thinking Guide',
    detail: 'Play your London System or Caro-Kann Defense against Stockfish\'s best moves, phase by phase, with the questions to ask before a move beside the board.',
    href: THINKING_GUIDE,
    status: 'guide',
  },
]

function PracticeHome({
  connectionState,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  onSessionFailure: SessionFailure
}) {
  const status = useDashboardStatus({ connectionState, onSessionFailure })
  return (
    <DashboardCards
      label="Training destinations"
      disconnectedText="Connect Lichess to see your progress"
      cards={DASHBOARD_CARDS.map(({ status: key, ...card }) => ({
        ...card,
        status: status === null ? connectedStatus(connectionState, { kind: 'loading' }) : status[key],
      }))}
    />
  )
}
