// Openings: the dashboard, studies, My Openings, and repertoires.
import { lazy } from 'react'
import { OPENINGS_HOME, openingsPage, parseOpeningCardRoute } from '../../features/openings/openingsRoutes'
import { parseRepertoireRoute } from '../../features/openings/repertoireRoutes'
import { OPENINGS_TITLES } from '../navigation'
import { useHashAddress, useShell, type PageHandle } from '../shell'
import { DashboardPage } from './DashboardPage'
import { AccountPending } from '../../shared/ui/AccountPending'

const MyOpenings = lazy(() => import('../../features/openings/MyOpenings').then((m) => ({ default: m.MyOpenings })))
const OpeningView = lazy(() => import('../../features/openings/OpeningView').then((m) => ({ default: m.OpeningView })))
const OpeningsDashboard = lazy(() => import('../../features/openings/OpeningsDashboard').then((m) => ({ default: m.OpeningsDashboard })))
const StudySourcesPanel = lazy(() => import('../../features/openings/OpeningStudySources').then((m) => ({ default: m.StudySourcesPanel })))
const Repertoires = lazy(() => import('../../features/openings/Repertoires').then((m) => ({ default: m.Repertoires })))

/** Every Openings view an address can name; at most one is set. */
function openingsViews(hash: string) {
  return {
    page: openingsPage(hash),
    card: parseOpeningCardRoute(hash),
    repertoire: parseRepertoireRoute(hash),
  }
}

export const openingsHandle: PageHandle = {
  page: (hash) => {
    const { page, card, repertoire } = openingsViews(hash)
    const section = OPENINGS_HOME
    if (page !== null) return { section, title: OPENINGS_TITLES[page], centered: page === 'home', wide: true }
    if (card !== null) return { section, title: OPENINGS_TITLES.mine, wide: true }
    if (repertoire !== null) {
      const title = repertoire.kind === 'list' ? 'Repertoires' : repertoire.kind === 'train' ? 'Train Repertoires' : 'Repertoire'
      return { section, title, wide: true }
    }
    return null
  },
}

export function OpeningsPage() {
  const { access, accountKey, onSessionFailure } = useShell()
  const { page, card, repertoire } = openingsViews(useHashAddress())
  const connected = access === 'connected'
  if (page === 'home') return <OpeningsDashboard key={accountKey} connectionState={access} onSessionFailure={onSessionFailure} />
  if (page === 'mine' && connected) return <MyOpenings key={accountKey} onSessionFailure={onSessionFailure} />
  if (card !== null && connected) return <OpeningView key={`${accountKey} ${card}`} openingKey={card} onSessionFailure={onSessionFailure} />
  if (page === 'studies' && connected) return <StudySourcesPanel key={accountKey} onSessionFailure={onSessionFailure} />
  if (repertoire !== null && connected) {
    return <Repertoires key={accountKey} route={repertoire} onSessionFailure={onSessionFailure} />
  }
  // The other Openings pages wait for the local account.
  if (access !== 'connected' && (page !== null || card !== null || repertoire !== null)) {
    return <AccountPending access={access} />
  }
  return <DashboardPage />
}
