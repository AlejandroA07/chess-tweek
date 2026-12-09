import { useCallback, useEffect, useState } from 'react'
import { GUIDED_GAME, GuidedGame } from './GuidedGame'
import { GuidedReasoning } from './GuidedReasoning'
import { PuzzleLoop } from './PuzzleLoop'
import styles from './ThinkingPractice.module.css'
import { DashboardCards, connectedStatus } from './DashboardCards'
import { useDashboardStatus, type DashboardStatus } from './trainingDashboardStatus'
import { loadCatalog, type Catalog } from './thinkingPracticeApi'
import type { ConnectionState, SessionFailure } from './thinkingPracticeParts'

export type ThinkingRoute =
  | { kind: 'home' }
  | { kind: 'guided' }
  | { kind: 'loop' }
  | { kind: 'game'; gameId: number | null }

export const THINKING_HOME = '#/training/thinking'
export const GUIDED = '#/training/thinking/guided'
export const PUZZLE_LOOP = '#/training/thinking/loop'

/** The Thinking Practice route for a hash, or null when the hash is not one. */
export function thinkingRoute(hash: string): ThinkingRoute | null {
  if (hash === THINKING_HOME) return { kind: 'home' }
  if (hash === GUIDED) return { kind: 'guided' }
  if (hash === PUZZLE_LOOP) return { kind: 'loop' }
  if (hash === GUIDED_GAME) return { kind: 'game', gameId: null }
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
  return <RoutineMode connectionState={connectionState} route={route} onSessionFailure={onSessionFailure} />
}

/** Puzzle Loop and Guided Game share the routine from the Thinking Practice catalog. */
function RoutineMode({
  connectionState,
  route,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  route: Extract<ThinkingRoute, { kind: 'loop' | 'game' }>
  onSessionFailure: SessionFailure
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  const load = useCallback(async (signal?: AbortSignal) => {
    setState('loading')
    try {
      setCatalog(await loadCatalog(signal))
      setState('ready')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setState('failed')
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  if (state === 'loading') {
    return (
      <section className={styles.panel} aria-live="polite">
        <p className={styles.eyebrow}>Training</p>
        <h2>Loading {modeName(route)}…</h2>
      </section>
    )
  }
  if (state === 'failed' || catalog === null) {
    return (
      <section className={styles.panel}>
        <p className={styles.eyebrow}>Training</p>
        <h2>{modeName(route)} could not be loaded</h2>
        <p>The local backend did not return valid practice material. Your saved practice is unchanged.</p>
        <button className={styles.secondaryButton} type="button" onClick={() => void load()}>
          Retry
        </button>
      </section>
    )
  }
  if (route.kind === 'loop') {
    return (
      <PuzzleLoop
        connectionState={connectionState}
        routine={catalog.routine}
        onSessionFailure={onSessionFailure}
      />
    )
  }
  return (
    <GuidedGame
      // A different saved game starts fresh.
      key={route.gameId ?? 'new'}
      connectionState={connectionState}
      routine={catalog.routine}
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
          Guided Reasoning practises your own Hard to Solve puzzles, which are saved for your connected
          account on this Mac. Connect Lichess from Dashboard to start.
        </p>
      )}
    </section>
  )
}

function modeName(route: ThinkingRoute) {
  return route.kind === 'loop' ? 'Puzzle Loop' : route.kind === 'game' ? 'Guided Game' : 'Guided Reasoning'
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
    title: 'Puzzle Loop',
    detail: 'The same routine applied again and again to your own mistakes, ordinary moves from your games, and library puzzles, without knowing which kind comes next.',
    href: PUZZLE_LOOP,
    status: 'loop',
  },
  {
    title: 'Grandmaster Thinking Method',
    detail: 'The guided course: short lessons on the move routine, each with board exercises and hints, in your own order and at your own pace.',
    href: '#/training',
    status: 'course',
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
