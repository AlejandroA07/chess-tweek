import { useState } from 'react'
import { GUIDED_GAME, GuidedGame } from './GuidedGame'
import { GuidedReasoning } from '../puzzles/GuidedReasoning'
import styles from './ThinkingPractice.module.css'
import { DashboardCards, connectedStatus } from '../../shared/ui/DashboardCards'
import { OPENINGS_PUZZLES, OpeningsPuzzlePlayer, OpeningsPuzzlesHome, OpeningsPuzzleVariation } from '../puzzles/OpeningsPuzzles'
import { useDashboardStatus, type DashboardStatus } from './trainingDashboardStatus'
import { GuideCardScreen, ThinkingGuideHome } from './ThinkingGuide'
import { ForkFamiliesHome, ForkFamilyPage, ForkFamilyPlayer } from '../puzzles/ForkFamilies'
import { guideCard, THINKING_GUIDE } from './guideCards'
import type { ConnectionState, SessionFailure } from './thinkingPracticeParts'

export {
  FORK_FAMILIES,
  GUIDED,
  OLD_COURSE,
  OPENINGS_PUZZLES,
  PUZZLE_LOOP,
  THINKING_GUIDE,
  THINKING_HOME,
  thinkingRoute,
  trainingRedirect,
  type ThinkingRoute,
} from './trainingRoutes'
import { FORK_FAMILIES, GUIDED, THINKING_HOME, type ThinkingRoute } from './trainingRoutes'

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
  if (route.kind === 'families') {
    // Fork families keeps the place in each package for the connected account.
    if (connectionState !== 'connected') return <ConnectPanel connectionState={connectionState} route={route} />
    if (route.family === null) return <ForkFamiliesHome onSessionFailure={onSessionFailure} />
    if (route.band === null) {
      return <ForkFamilyPage key={route.family} family={route.family} onSessionFailure={onSessionFailure} />
    }
    return <ForkFamilyPlayer key={`${route.family}/${route.band}`} family={route.family} band={route.band}
      onSessionFailure={onSessionFailure} />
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
            : route.kind === 'families'
              ? 'Fork families keeps your place in each package for your connected account on this Mac.'
              : 'Guided Reasoning practises your own Hard to Solve puzzles, which are saved for your connected account on this Mac.'}
          {' '}Connect Lichess from Dashboard to start.
        </p>
      )}
    </section>
  )
}

function modeName(route: ThinkingRoute) {
  if (route.kind === 'openings') return 'Openings Puzzles'
  if (route.kind === 'families') return 'Fork families'
  return route.kind === 'game' ? 'Guided Game' : 'Guided Reasoning'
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
    title: 'Fork families',
    detail: 'Lichess fork puzzles grouped by the piece that forks, each family in four rating packages that start with the fewest pieces on the board.',
    href: FORK_FAMILIES,
    status: 'families',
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
  const [attempt, setAttempt] = useState(0)
  const status = useDashboardStatus({ connectionState, onSessionFailure, attempt })
  return (
    <DashboardCards
      onRetry={connectionState === 'connected' ? () => setAttempt((count) => count + 1) : undefined}
      label="Training destinations"
      heading="Training destinations"
      columns={3}
      disconnectedText="Connect Lichess to see your progress"
      cards={DASHBOARD_CARDS.map(({ status: key, ...card }) => ({
        ...card,
        status: status === null ? connectedStatus(connectionState, { kind: 'loading' }) : status[key],
      }))}
    />
  )
}
