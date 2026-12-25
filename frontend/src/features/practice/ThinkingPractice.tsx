import { useState } from 'react'
import { GUIDED_GAME, GuidedGame } from './GuidedGame'
import { PlayGame } from './PlayGame'
import { GuidedReasoning } from '../puzzles/GuidedReasoning'
import styles from './ThinkingPractice.module.css'
import { DashboardCards, connectedStatus } from '../../shared/ui/DashboardCards'
import { OPENINGS_PUZZLES, OpeningsPuzzlePlayer, OpeningsPuzzlesHome, OpeningsPuzzleVariation } from '../puzzles/OpeningsPuzzles'
import { useDashboardStatus, type DashboardStatus } from './trainingDashboardStatus'
import { ForkFamiliesHome, ForkFamilyPage, ForkFamilyPlayer } from '../puzzles/ForkFamilies'
import type { ConnectionState, SessionFailure } from './thinkingPracticeParts'

export {
  GUIDED,
  OPENINGS_PUZZLES,
  PUZZLE_LOOP,
  TACTIC_PATTERNS,
  THINKING_HOME,
  thinkingRoute,
  trainingRedirect,
  type ThinkingRoute,
} from './trainingRoutes'
import { GUIDED, PLAY_A_GAME, TACTIC_PATTERNS, THINKING_HOME, type ThinkingRoute } from './trainingRoutes'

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
  if (route.kind === 'play') {
    // The games and the results at each rating are kept for the account.
    if (connectionState !== 'connected') return <ConnectPanel connectionState={connectionState} route={route} />
    return <PlayGame onSessionFailure={onSessionFailure} />
  }
  if (route.kind === 'families') {
    // Tactic patterns keeps the place in each package for the connected account.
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
              ? 'Tactic patterns keeps your place in each package for your connected account on this Mac.'
              : route.kind === 'play'
                ? 'Play a game keeps your games and your results at each rating for your account on this Mac.'
                : 'Guided Reasoning practises your own Hard to Solve puzzles, which are saved for your connected account on this Mac.'}
          {' '}Connect Lichess from Dashboard to start.
        </p>
      )}
    </section>
  )
}

function modeName(route: ThinkingRoute) {
  if (route.kind === 'openings') return 'Openings Puzzles'
  if (route.kind === 'families') return 'Tactic patterns'
  if (route.kind === 'play') return 'Play a game'
  return route.kind === 'game' ? 'Practice positions' : 'Guided Reasoning'
}

/** The Training dashboard: one compact card per Training destination, all the same size, in menu order. */
const DASHBOARD_CARDS: { title: string; detail: string; href: string; status: keyof DashboardStatus }[] = [
  {
    title: 'Practice positions',
    detail: 'An untimed game from a position in your own games or from the start, with a review of each of your moves that you can keep or retry.',
    href: GUIDED_GAME,
    status: 'game',
  },
  {
    title: 'Play a game',
    detail: 'A clean game against Stockfish at any rating from 400 to full strength: only the board and the clocks, with the openings you choose for it.',
    href: PLAY_A_GAME,
    status: 'play',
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
    title: 'Tactic patterns',
    detail: 'Lichess tactic puzzles grouped by pattern, forks first: one family per forking piece, each in four rating packages that start with the fewest pieces on the board.',
    href: TACTIC_PATTERNS,
    status: 'families',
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
      columns={2}
      disconnectedText="Connect Lichess to see your progress"
      cards={DASHBOARD_CARDS.map(({ status: key, ...card }) => ({
        ...card,
        status: status === null ? connectedStatus(connectionState, { kind: 'loading' }) : status[key],
      }))}
    />
  )
}
