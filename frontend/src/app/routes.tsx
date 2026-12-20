// The app's routes (React Router, docs/specs/platform-upgrade.md Part 5.2). Addresses stay hash
// addresses, `#/games/…`, so links and bookmarks from before keep working and the backend serves
// one page. Each destination is one route; its page reads the rest of the address with the
// feature's own route parser, which checks every part of it.
// Every page but the Dashboard loads its screens' code when it is first opened (React `lazy` in
// `pages/`), so the first load carries only the shell, the router, and the Dashboard.
import { Navigate, type RouteObject } from 'react-router'
import { SETTINGS } from '../shared/ui/settingsRoute'
import { trainingRedirect } from '../features/practice/trainingRoutes'
import { AppLayout } from './AppLayout'
import { DASHBOARD, REPORTS } from './navigation'
import { DASHBOARD_PAGE, fixedPage, useHashAddress } from './shell'
import { DashboardPage } from './pages/DashboardPage'
import { EmptyPage } from './pages/EmptyPage'
import { GamesPage, gamesHandle } from './pages/GamesPage'
import { OpeningsPage, openingsHandle } from './pages/OpeningsPage'
import { PuzzlesPage, puzzlesHandle } from './pages/PuzzlesPage'
import { SettingsPage } from './pages/SettingsPage'
import { TrainingPage, trainingHandle } from './pages/TrainingPage'

/** The current address for a retired one: Admin became Settings, and old Training addresses moved. */
function retiredAddressTarget(hash: string): string | null {
  return hash === '#/admin' ? SETTINGS : trainingRedirect(hash)
}

/**
 * Rewrites a retired address in place before the router starts, so the first page shown is
 * already its replacement.
 */
export function followRetiredAddress() {
  const target = retiredAddressTarget(window.location.hash)
  if (target !== null) {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${target}`)
  }
}

/** A retired address opened from inside the app: replaced by its successor in the history. */
function RetiredAddress() {
  const target = retiredAddressTarget(useHashAddress())
  return target === null ? <DashboardPage /> : <Navigate to={target.slice(1)} replace />
}

const dashboard = fixedPage(DASHBOARD_PAGE)

export const appRoutes: RouteObject[] = [
  {
    path: '/',
    Component: AppLayout,
    children: [
      { index: true, Component: DashboardPage, handle: dashboard },
      { path: DASHBOARD.slice(2), Component: DashboardPage, handle: dashboard },
      { path: 'training', Component: RetiredAddress },
      { path: 'training/thinking/loop', Component: RetiredAddress },
      { path: 'training/lessons/:lesson', Component: RetiredAddress },
      { path: 'training/*', Component: TrainingPage, handle: trainingHandle },
      { path: 'games/*', Component: GamesPage, handle: gamesHandle },
      {
        path: REPORTS.slice(2),
        element: <EmptyPage section={REPORTS} />,
        handle: fixedPage({ section: REPORTS, title: 'Reports' }),
      },
      { path: 'puzzles/*', Component: PuzzlesPage, handle: puzzlesHandle },
      { path: 'openings/*', Component: OpeningsPage, handle: openingsHandle },
      { path: SETTINGS.slice(2), Component: SettingsPage, handle: fixedPage({ section: SETTINGS, title: 'Settings' }) },
      { path: 'admin', Component: RetiredAddress },
      // Any other address shows the Dashboard, as before.
      { path: '*', Component: DashboardPage, handle: dashboard },
    ],
  },
]
