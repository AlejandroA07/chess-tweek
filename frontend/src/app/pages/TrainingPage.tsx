// Training: Guided Game, Guided Reasoning, Openings Puzzles, Fork families, and the Thinking Guide.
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
      centered: view.kind === 'home' || (view.kind === 'openings' && view.variation === null) ||
        (view.kind === 'guide' && view.card === null),
      wide: true,
    }
  },
}

export function TrainingPage() {
  const { access, accountKey, onSessionFailure } = useShell()
  const view = thinkingRoute(useHashAddress())
  if (view === null) return <DashboardPage />
  return <ThinkingPractice key={accountKey} connectionState={access} route={view} onSessionFailure={onSessionFailure} />
}
