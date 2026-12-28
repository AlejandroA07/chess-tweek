import { useState } from 'react'
import { boardLineHref, EXPLORER } from './explorerRoute'
import { GuidedGame } from './GuidedGame'
import { PlayGame } from './PlayGame'
import { GuidedReasoning } from '../puzzles/GuidedReasoning'
import { DashboardCards, connectedStatus } from '../../shared/ui/DashboardCards'
import { OPENINGS_PUZZLES, OpeningsPuzzlePlayer, OpeningsPuzzlesHome, OpeningsPuzzleVariation } from '../puzzles/OpeningsPuzzles'
import { useDashboardStatus, type DashboardStatus } from './trainingDashboardStatus'
import { TacticPatternsHome, TacticFamilyPage, TacticFamilyPlayer } from '../puzzles/TacticPatterns'
import { WoodpeckerHome } from '../puzzles/Woodpecker'
import { WoodpeckerPlayer } from '../puzzles/WoodpeckerPlayer'
import type { SessionFailure } from './thinkingPracticeParts'
import { AccountPending, type AccountAccess } from '../../shared/ui/AccountPending'
import { reloadPage } from '../../shared/ui/reloadPage'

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
import { GUIDED, PLAY_A_GAME, TACTIC_PATTERNS, THINKING_HOME, WOODPECKER, type ThinkingRoute } from './trainingRoutes'

export function ThinkingPractice({
  connectionState,
  lichessMissing = false,
  route,
  onSessionFailure,
}: {
  connectionState: AccountAccess
  /** Lichess is known not to be connected: the Explorer says what that changes. */
  lichessMissing?: boolean
  route: ThinkingRoute
  onSessionFailure: SessionFailure
}) {
  if (route.kind === 'home') {
    return <PracticeHome connectionState={connectionState} onSessionFailure={onSessionFailure} />
  }
  if (route.kind === 'guided') {
    // Guided Reasoning practises the account's own Hard to Solve puzzles, so it needs the local account.
    if (connectionState !== 'connected') return <AccountPending access={connectionState} />
    return <GuidedReasoning backHref={THINKING_HOME} onSessionFailure={onSessionFailure} />
  }
  if (route.kind === 'play') {
    // The games and the results at each rating are kept for the account.
    if (connectionState !== 'connected') return <AccountPending access={connectionState} />
    return <PlayGame onSessionFailure={onSessionFailure} />
  }
  if (route.kind === 'families') {
    // Tactic patterns keeps the place in each package for the local account.
    if (connectionState !== 'connected') return <AccountPending access={connectionState} />
    if (route.family === null) return <TacticPatternsHome onSessionFailure={onSessionFailure} />
    if (route.band === null) {
      return <TacticFamilyPage key={`${route.family}/${route.group ?? ''}`} family={route.family} group={route.group}
        onSessionFailure={onSessionFailure} />
    }
    return <TacticFamilyPlayer key={`${route.family}/${route.group ?? ''}/${route.band}`} family={route.family}
      group={route.group} band={route.band} onSessionFailure={onSessionFailure} />
  }
  if (route.kind === 'woodpecker') {
    // Woodpecker keeps its sets and results for the local account.
    if (connectionState !== 'connected') return <AccountPending access={connectionState} />
    if (route.set === null) return <WoodpeckerHome onSessionFailure={onSessionFailure} />
    return <WoodpeckerPlayer key={route.set} kind={route.set} onSessionFailure={onSessionFailure} />
  }
  if (route.kind === 'openings') {
    // Openings Puzzles keeps progress for the local account.
    if (connectionState !== 'connected') return <AccountPending access={connectionState} />
    if (route.line === null) return <OpeningsPuzzlesHome onSessionFailure={onSessionFailure} />
    const key = `${route.line.opening}/${route.line.variation}/${route.phase ?? ''}`
    if (route.phase === null) return <OpeningsPuzzleVariation key={key} line={route.line} onSessionFailure={onSessionFailure} />
    return <OpeningsPuzzlePlayer key={key} line={route.line} phase={route.phase} onSessionFailure={onSessionFailure} />
  }
  return (
    <GuidedGame
      // A different saved game or line starts fresh.
      key={route.gameId ?? (route.line === undefined ? 'new' : boardLineHref(route.line))}
      connectionState={connectionState}
      lichessMissing={lichessMissing}
      gameId={route.gameId}
      line={route.line}
      onSessionFailure={onSessionFailure}
    />
  )
}

/** The Training dashboard: one compact card per Training destination, all the same size, in menu order. */
const DASHBOARD_CARDS: { title: string; detail: string; href: string; status: keyof DashboardStatus }[] = [
  {
    title: 'Explorer',
    detail: 'One board for any position: from the start, an opening or your own games, for both sides or against replies, with Stockfish\'s verdict on each move when you want it.',
    href: EXPLORER,
    status: 'game',
  },
  {
    title: 'Play Stockfish',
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
    detail: 'Lichess puzzles from the openings on My Openings, by variation, in an Opening and a Middlegame package, with the variation\'s starting position beside the board.',
    href: OPENINGS_PUZZLES,
    status: 'openings',
  },
  {
    title: 'Tactic patterns',
    detail: 'Lichess tactic puzzles grouped by pattern, in packages by rating that start with the fewest pieces on the board.',
    href: TACTIC_PATTERNS,
    status: 'families',
  },
  {
    title: 'Woodpecker',
    detail: 'One set of Lichess puzzles a little below your rating, solved again and again in half the days, until you solve all of it in one day.',
    href: WOODPECKER,
    status: 'woodpecker',
  },
]

function PracticeHome({
  connectionState,
  onSessionFailure,
}: {
  connectionState: AccountAccess
  onSessionFailure: SessionFailure
}) {
  const [attempt, setAttempt] = useState(0)
  const status = useDashboardStatus({ connectionState, onSessionFailure, attempt })
  return (
    <DashboardCards
      onRetry={connectionState === 'connected' ? () => setAttempt((count) => count + 1) : reloadPage}
      label="Training destinations"
      heading="Training destinations"
      columns={2}
      cards={DASHBOARD_CARDS.map(({ status: key, ...card }) => ({
        ...card,
        status: status === null ? connectedStatus(connectionState, { kind: 'loading' }) : status[key],
      }))}
    />
  )
}
