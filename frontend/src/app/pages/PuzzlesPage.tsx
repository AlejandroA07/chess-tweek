// Puzzles: the dashboard, themes, openings, pattern ladders, Own Puzzles, and repetition.
import { lazy } from 'react'
import { puzzleRoute } from '../../features/puzzles/puzzleRoutes'
import { useHashAddress, useShell, type PageHandle } from '../shell'
import { DashboardPage } from './DashboardPage'

const PuzzleTraining = lazy(() => import('../../features/puzzles/PuzzleTraining').then((m) => ({ default: m.PuzzleTraining })))

export const puzzlesHandle: PageHandle = {
  page: (hash) => {
    const view = puzzleRoute(hash)
    if (view === null) return null
    const home = view.kind === 'dashboard'
    return { section: '#/puzzles', title: home ? 'Puzzles Dashboard' : 'Puzzles', centered: home, wide: true }
  },
}

export function PuzzlesPage() {
  const { access, accountKey, onSessionFailure } = useShell()
  const view = puzzleRoute(useHashAddress())
  if (view === null) return <DashboardPage />
  return (
    <PuzzleTraining
      accountId={access === 'connected' ? accountKey : null}
      connectionState={access}
      route={view}
      onSessionFailure={onSessionFailure}
    />
  )
}
