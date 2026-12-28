// Openings: the dashboard, the explorer, studies, My Openings, repertoires, and saved playthroughs.
import { lazy } from 'react'
import { OPENINGS_HOME, openingsPage, parseOpeningCardRoute, parseSavedPlaythroughRoute } from '../../features/openings/openingsRoutes'
import { parseExplorerRoute, parseStudyRoute, studyHref } from '../../features/openings/explorerRoutes'
import { parseRepertoireRoute } from '../../features/openings/repertoireRoutes'
import { OPENINGS_TITLES } from '../navigation'
import { useHashAddress, useShell, type PageHandle } from '../shell'
import { DashboardPage } from './DashboardPage'
import { AccountPending } from '../../shared/ui/AccountPending'

const SavedPlaythroughPage = lazy(() => import('../../features/openings/SavedPlaythroughs').then((m) => ({ default: m.SavedPlaythroughPage })))
const OpeningStudy = lazy(() => import('../../features/openings/OpeningStudy').then((m) => ({ default: m.OpeningStudy })))
const MyOpenings = lazy(() => import('../../features/openings/MyOpenings').then((m) => ({ default: m.MyOpenings })))
const OpeningView = lazy(() => import('../../features/openings/OpeningView').then((m) => ({ default: m.OpeningView })))
const Openings = lazy(() => import('../../features/openings/Openings').then((m) => ({ default: m.Openings })))
const OpeningsDashboard = lazy(() => import('../../features/openings/OpeningsDashboard').then((m) => ({ default: m.OpeningsDashboard })))
const StudySourcesPanel = lazy(() => import('../../features/openings/OpeningStudySources').then((m) => ({ default: m.StudySourcesPanel })))
const Repertoires = lazy(() => import('../../features/openings/Repertoires').then((m) => ({ default: m.Repertoires })))

/** Every Openings view an address can name; at most one is set. */
function openingsViews(hash: string) {
  return {
    page: openingsPage(hash),
    card: parseOpeningCardRoute(hash),
    playthrough: parseSavedPlaythroughRoute(hash),
    study: parseStudyRoute(hash),
    repertoire: parseRepertoireRoute(hash),
    explorer: parseExplorerRoute(hash),
  }
}

export const openingsHandle: PageHandle = {
  page: (hash) => {
    const { page, card, playthrough, study, repertoire, explorer } = openingsViews(hash)
    const section = OPENINGS_HOME
    if (page !== null) return { section, title: OPENINGS_TITLES[page], centered: page === 'home', wide: true }
    if (card !== null) return { section, title: OPENINGS_TITLES.mine, wide: true }
    if (repertoire !== null) {
      const title = repertoire.kind === 'list' ? 'Repertoires' : repertoire.kind === 'train' ? 'Train Repertoires' : 'Repertoire'
      return { section, title, wide: true }
    }
    if (explorer !== null) return { section, title: 'Old Explorer', wide: true }
    if (study !== null) return { section, title: 'Openings', wide: true }
    if (playthrough !== null) return { section, title: 'Openings' }
    return null
  },
}

export function OpeningsPage() {
  const { access, accountKey, onSessionFailure } = useShell()
  const { page, card, playthrough, study, repertoire, explorer } = openingsViews(useHashAddress())
  const connected = access === 'connected'
  if (playthrough !== null && connected) {
    return <SavedPlaythroughPage key={`${accountKey} ${playthrough}`} id={playthrough} onSessionFailure={onSessionFailure} />
  }
  if (study !== null && connected) {
    return <OpeningStudy key={`${accountKey} ${studyHref(study)}`} route={study} onSessionFailure={onSessionFailure} />
  }
  if (page === 'home') return <OpeningsDashboard key={accountKey} connectionState={access} onSessionFailure={onSessionFailure} />
  if (page === 'mine' && connected) return <MyOpenings key={accountKey} onSessionFailure={onSessionFailure} />
  if (card !== null && connected) return <OpeningView key={`${accountKey} ${card}`} openingKey={card} onSessionFailure={onSessionFailure} />
  if (page === 'studies' && connected) return <StudySourcesPanel key={accountKey} onSessionFailure={onSessionFailure} />
  if (repertoire !== null && connected) {
    return <Repertoires key={accountKey} route={repertoire} onSessionFailure={onSessionFailure} />
  }
  if (explorer !== null && connected) return <Openings key={accountKey} explore={explorer} onSessionFailure={onSessionFailure} />
  // The other Openings pages wait for the local account.
  if (access !== 'connected' && (page !== null || card !== null || playthrough !== null || study !== null || repertoire !== null || explorer !== null)) {
    return <AccountPending access={access} />
  }
  return <DashboardPage />
}
