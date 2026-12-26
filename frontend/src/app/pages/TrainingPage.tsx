// Training: Practice positions, Play a game, Guided Reasoning, Openings Puzzles, Tactic patterns, and Woodpecker.
import { lazy } from 'react'
import { thinkingRoute } from '../../features/practice/trainingRoutes'
import { THINKING_TITLES } from '../navigation'
import { useHashAddress, useShell, type PageHandle } from '../shell'
import { DashboardPage } from './DashboardPage'

const ThinkingPractice = lazy(() => import('../../features/practice/ThinkingPractice').then((m) => ({ default: m.ThinkingPractice })))

export const trainingHandle: PageHandle = {
  page: (hash) => {
    const view = thinkingRoute(hash)
    if (view === null) return null
    return {
      section: '#/training',
      title: THINKING_TITLES[view.kind],
      centered: view.kind === 'home' || (view.kind === 'openings' && view.variation === null),
      wide: true,
    }
  },
}

export function TrainingPage() {
  const { access, accountKey, session, onSessionFailure } = useShell()
  const view = thinkingRoute(useHashAddress())
  if (view === null) return <DashboardPage />
  return (
    <ThinkingPractice
      key={accountKey}
      connectionState={access}
      lichessMissing={session.kind === 'disconnected'}
      route={view}
      onSessionFailure={onSessionFailure}
    />
  )
}
