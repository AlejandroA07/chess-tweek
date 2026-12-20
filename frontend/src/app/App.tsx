import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { createQueryClient, storeResult } from '../shared/api/queryClient'
import { SERVER_ERROR } from '../shared/api/trainingErrorCodes'
import { useLocalProfile } from '../features/accounts/useLocalProfile'
import styles from './App.module.css'
import { DashboardSummary } from './DashboardSummary'
import { PageFailure } from './PageFailure'
import { gameKey, parseGameKey } from '../features/games/gameRef'
import { MainDashboard } from './MainDashboard'
import { GAME_LISTS, GAMES_HOME, SAVED_PLAYTHROUGHS, gameList, gameListRoute } from '../features/games/gameLists'
import { SETTINGS } from '../shared/ui/settingsRoute'
import { OPENINGS_SECTIONS, openingsPage, parseSavedPlaythroughRoute } from '../features/openings/openingsRoutes'
import { PUZZLE_SECTIONS, puzzleRoute } from '../features/puzzles/puzzleRoutes'
import { parseExplorerRoute, parseStudyRoute, studyHref } from '../features/openings/explorerRoutes'
import { parseRepertoireRoute, REPERTOIRES } from '../features/openings/repertoireRoutes'
import { GUIDED_GAME } from '../features/practice/guidedGameRoute'
import { FORK_FAMILIES, GUIDED, OPENINGS_PUZZLES, THINKING_GUIDE, THINKING_HOME, thinkingRoute, trainingRedirect, type ThinkingRoute } from '../features/practice/trainingRoutes'

// Every page but the Dashboard loads its code when it is first opened, so the first load carries
// only the shell and the Dashboard. The route helpers above are small modules without screens.
const AdminAutomaticAnalysis = lazy(() => import('../features/admin/AdminAutomaticAnalysis').then((m) => ({ default: m.AdminAutomaticAnalysis })))
const AdminChessCom = lazy(() => import('../features/admin/AdminChessCom').then((m) => ({ default: m.AdminChessCom })))
const AdminEngine = lazy(() => import('../features/admin/AdminEngine').then((m) => ({ default: m.AdminEngine })))
const AdminGames = lazy(() => import('../features/admin/AdminGames').then((m) => ({ default: m.AdminGames })))
const AdminPuzzleCorpus = lazy(() => import('../features/admin/AdminPuzzleCorpus').then((m) => ({ default: m.AdminPuzzleCorpus })))
const ProfileSettings = lazy(() => import('../features/admin/ProfileSettings').then((m) => ({ default: m.ProfileSettings })))
const SetupStatus = lazy(() => import('../features/admin/SetupStatus').then((m) => ({ default: m.SetupStatus })))
const GameReview = lazy(() => import('../features/games/GameReview').then((m) => ({ default: m.GameReview })))
const GamesDashboard = lazy(() => import('../features/games/GamesDashboard').then((m) => ({ default: m.GamesDashboard })))
const GamesLibrary = lazy(() => import('../features/games/GamesLibrary').then((m) => ({ default: m.GamesLibrary })))
const SavedPlaythroughPage = lazy(() => import('../features/openings/SavedPlaythroughs').then((m) => ({ default: m.SavedPlaythroughPage })))
const SavedPlaythroughsPanel = lazy(() => import('../features/openings/SavedPlaythroughs').then((m) => ({ default: m.SavedPlaythroughsPanel })))
const PuzzleTraining = lazy(() => import('../features/puzzles/PuzzleTraining').then((m) => ({ default: m.PuzzleTraining })))
const OpeningStudy = lazy(() => import('../features/openings/OpeningStudy').then((m) => ({ default: m.OpeningStudy })))
const OpeningNotes = lazy(() => import('../features/openings/Openings').then((m) => ({ default: m.OpeningNotes })))
const Openings = lazy(() => import('../features/openings/Openings').then((m) => ({ default: m.Openings })))
const OpeningsDashboard = lazy(() => import('../features/openings/OpeningsDashboard').then((m) => ({ default: m.OpeningsDashboard })))
const StudySourcesPanel = lazy(() => import('../features/openings/OpeningStudySources').then((m) => ({ default: m.StudySourcesPanel })))
const Repertoires = lazy(() => import('../features/openings/Repertoires').then((m) => ({ default: m.Repertoires })))
const ThinkingPractice = lazy(() => import('../features/practice/ThinkingPractice').then((m) => ({ default: m.ThinkingPractice })))

type IconName = 'dashboard' | 'training' | 'games' | 'reports' | 'puzzles' | 'openings' | 'admin'
type EmptyState = { eyebrow: string; title: string; description: string }
/** `href` identifies the section; `link`, when set, is where its header link leads. */
type Route = { href: string; link?: string; icon: IconName; label: string; emptyState: EmptyState }
type RatingSpeed = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'correspondence'
type LichessAccount = {
  id: string
  username: string
  ratings: Record<RatingSpeed, number | null>
  /** When the ratings were last read from Lichess. */
  ratingsCheckedAt: string
}
const SESSION_QUERY = ['session'] as const

type SessionState =
  | { kind: 'checking' }
  | { kind: 'disconnected' }
  | { kind: 'connected'; account: LichessAccount }
  | { kind: 'unavailable' }
type CallbackNotice = 'cancelled' | 'invalid' | 'unavailable'

const navigation: Route[] = [
  {
    href: '#/dashboard',
    icon: 'dashboard',
    label: 'Dashboard',
    emptyState: {
      eyebrow: 'Your private chess workspace',
      title: 'No chess activity yet',
      description:
        'Ratings, recent games, reports, and training will appear here after you connect Lichess. Everything stays local on this Mac.',
    },
  },
  {
    href: '#/training',
    link: THINKING_HOME,
    icon: 'training',
    label: 'Training',
    emptyState: {
      eyebrow: 'Guided chess study',
      title: 'Training could not be loaded',
      description: 'Guided Game, Guided Reasoning, Openings Puzzles, and the Thinking Guide will appear here.',
    },
  },
  {
    href: '#/games',
    icon: 'games',
    label: 'Games',
    emptyState: {
      eyebrow: 'Local game library',
      title: 'No games stored on this Mac',
      description: 'Completed games appear here after you connect Lichess and get them in Settings.',
    },
  },
  {
    href: '#/reports',
    icon: 'reports',
    label: 'Reports',
    emptyState: {
      eyebrow: 'Overall Games Analysis',
      title: 'No saved reports yet',
      description:
        'Reports will appear here after exactly 10 eligible games have completed My Moves analysis.',
    },
  },
  {
    href: '#/puzzles',
    icon: 'puzzles',
    label: 'Puzzles',
    emptyState: {
      eyebrow: 'Private chess training',
      title: 'No puzzle training yet',
      description:
        'Daily, mixed, and report-owned puzzle training will appear here as its source material becomes available.',
    },
  },
  {
    href: '#/openings',
    icon: 'openings',
    label: 'Openings',
    emptyState: {
      eyebrow: 'Opening explorer',
      title: 'Connect Lichess to explore openings',
      description:
        'The explorer shows Masters and Lichess statistics through your Lichess connection, your own games from both sites, and your opening notes.',
    },
  },
  {
    href: SETTINGS,
    icon: 'admin',
    label: 'Settings',
    emptyState: {
      eyebrow: 'Settings',
      title: 'Connect Lichess to change your settings',
      description:
        'Your profile, Lichess and Chess.com accounts, game retrieval, Stockfish, and the Puzzle library are set here.',
    },
  },
]

/** Each Training screen's page title: the dashboard or the mode's own name. */
const THINKING_TITLES: Record<ThinkingRoute['kind'], string> = {
  home: 'Training Dashboard',
  game: 'Guided Game',
  guided: 'Guided Reasoning',
  openings: 'Openings Puzzles',
  families: 'Fork families',
  guide: 'Thinking Guide',
}

/**
 * The Training sub-menu, in the Training dashboard's card order. `kinds` are the Thinking Practice
 * screens a section covers.
 */
const TRAINING_SECTIONS: { label: string; href: string; kinds: ThinkingRoute['kind'][] }[] = [
  { label: 'Training Dashboard', href: THINKING_HOME, kinds: ['home'] },
  { label: 'Guided Game', href: GUIDED_GAME, kinds: ['game'] },
  { label: 'Guided Reasoning', href: GUIDED, kinds: ['guided'] },
  { label: 'Openings Puzzles', href: OPENINGS_PUZZLES, kinds: ['openings'] },
  { label: 'Fork families', href: FORK_FAMILIES, kinds: ['families'] },
  { label: 'Thinking Guide', href: THINKING_GUIDE, kinds: ['guide'] },
]

/** Each Openings page's title; explorer positions are titled "Explorer". */
const OPENINGS_TITLES = { home: 'Openings Dashboard', mine: 'My Openings', studies: 'Studies' } as const

/** The Games sub-menu: the Games Dashboard, each games list, then Saved Playthroughs. */
const GAMES_SECTIONS: { label: string; href: string }[] = [
  { label: 'Games Dashboard', href: GAMES_HOME },
  ...GAME_LISTS.map((list) => ({ label: list.title, href: list.href })),
  { label: 'Saved Playthroughs', href: SAVED_PLAYTHROUGHS },
]

/** The application, with the query client every server read goes through. */
export function App() {
  const [queryClient] = useState(createQueryClient)
  return (
    <QueryClientProvider client={queryClient}>
      <AppShell />
    </QueryClientProvider>
  )
}

function AppShell() {
  const [route, setRoute] = useState(currentRoute)
  const [currentHash, setCurrentHash] = useState(() => window.location.hash)
  const [reviewGame, setReviewGame] = useState(currentReviewGame)
  const [thinkingView, setThinkingView] = useState(currentThinkingRoute)
  const [puzzleView, setPuzzleView] = useState(currentPuzzleRoute)
  const [explorerView, setExplorerView] = useState(currentExplorerRoute)
  const [studyView, setStudyView] = useState(currentStudyRoute)
  const [savedPlaythrough, setSavedPlaythrough] = useState(currentSavedPlaythrough)
  const [repertoireView, setRepertoireView] = useState(currentRepertoireRoute)
  const [navigationOpen, setNavigationOpen] = useState(false)
  // The header item whose sub-menu is open: hovered, or holding keyboard focus.
  // Keyed by the item's address.
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  // After Escape, focus returns to the item without reopening its menu until focus leaves it.
  const escapedMenu = useRef<string | null>(null)
  // A tap that found its item's sub-menu closed opens it instead of following the link.
  const tapOpensMenu = useRef(false)
  const primaryNavigation = useRef<HTMLElement | null>(null)

  // A tap or click outside the header menu closes an open sub-menu (touch has no mouse leave).
  useEffect(() => {
    if (openMenu === null) return
    const closeOutside = (event: PointerEvent) => {
      if (!primaryNavigation.current?.contains(event.target as Node)) setOpenMenu(null)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [openMenu])
  const queryClient = useQueryClient()
  const sessionQuery = useQuery({ queryKey: SESSION_QUERY, queryFn: ({ signal }) => readSession(signal) })
  // Checking while the session is read, also again after Retry; unavailable when it cannot be read.
  const session: SessionState = sessionQuery.isFetching || sessionQuery.isPending
    ? { kind: 'checking' }
    : sessionQuery.isError ? { kind: 'unavailable' } : sessionQuery.data
  // Created without asking the first time, named after the Chess.com or Lichess account if any.
  const profile = useLocalProfile(sessionQuery.isPending ? { kind: 'checking' }
    : sessionQuery.data?.kind === 'connected' ? { kind: 'connected', username: sessionQuery.data.account.username }
      : { kind: 'none' })
  // Pages open with the local profile, without Lichess (platform upgrade Part 2.1); without a
  // profile they follow the Lichess session as before. Lichess itself is only the session's.
  const access: SessionState['kind'] = profile !== null ? 'connected' : session.kind
  const accountKey = profile !== null ? 'profile' : session.kind === 'connected' ? session.account.id : session.kind
  const setSession = useCallback((next: SessionState) => {
    void storeResult(queryClient, SESSION_QUERY, next)
  }, [queryClient])
  const [accountAction, setAccountAction] = useState<'idle' | 'connecting' | 'logging-out'>('idle')
  const [accountError, setAccountError] = useState<string | null>(null)
  const [callbackNotice, setCallbackNotice] = useState<CallbackNotice | null>(readCallbackNotice)

  const retrySession = () => {
    setAccountError(null)
    void sessionQuery.refetch()
  }

  const handleCatalogSessionFailure = useCallback(
    (failure: 'not_connected' | 'session_unavailable') => {
      setAccountError(null)
      setSession(failure === 'not_connected' ? { kind: 'disconnected' } : { kind: 'unavailable' })
    },
    [setSession],
  )

  // The routes already read a retired address as its replacement; this rewrites the address shown.
  useEffect(() => {
    followRedirect()
    window.addEventListener('hashchange', followRedirect)
    return () => window.removeEventListener('hashchange', followRedirect)
  }, [])

  useEffect(() => {
    const updateRoute = () => {
      setRoute(currentRoute())
      setCurrentHash(window.location.hash)
      setReviewGame(currentReviewGame())
      setThinkingView(currentThinkingRoute())
      setPuzzleView(currentPuzzleRoute())
      setExplorerView(currentExplorerRoute())
      setStudyView(currentStudyRoute())
      setSavedPlaythrough(currentSavedPlaythrough())
      setRepertoireView(currentRepertoireRoute())
      setNavigationOpen(false)
      setOpenMenu(null)
    }
    window.addEventListener('hashchange', updateRoute)
    return () => window.removeEventListener('hashchange', updateRoute)
  }, [])

  useEffect(() => {
    if (!callbackNotice) return
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`)
  }, [callbackNotice])

  const logout = async () => {
    setAccountAction('logging-out')
    setAccountError(null)

    try {
      const response = await fetch('/api/lichess/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      if (!response.ok) throw new Error('Logout request failed')
      // Nothing read for the account stays in memory once it has logged out.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_QUERY[0] })
      setSession({ kind: 'disconnected' })
    } catch {
      setAccountError('Logout did not complete. Check the local backend and try again.')
    } finally {
      setAccountAction('idle')
    }
  }

  const submenus: Record<string, { label: string; href: string | null; current: boolean }[]> = {
    '#/training': TRAINING_SECTIONS.map(({ label, href, kinds }) => ({
      label,
      href,
      current: route.href === '#/training' &&
        (thinkingView === null ? kinds.length === 0 : kinds.includes(thinkingView.kind)),
    })),
    '#/games': GAMES_SECTIONS.map((section) => ({
      ...section,
      current: reviewGame === null && section.href === (currentHash || GAMES_HOME),
    })),
    '#/puzzles': PUZZLE_SECTIONS.map((section) => ({
      ...section,
      current: puzzleView !== null && section.href === currentHash,
    })),
    // Every explorer position is the Explorer page.
    '#/openings': OPENINGS_SECTIONS.map((section) => ({
      ...section,
      current: section.href === currentHash || (explorerView !== null && section.href === '#/openings/explore') ||
        (repertoireView !== null && section.href === REPERTOIRES),
    })),
  }

  const gameListView = gameListRoute(currentHash)
  const playthroughsPage = currentHash === SAVED_PLAYTHROUGHS
  const gamesHome = route.href === '#/games' && reviewGame === null && gameListView === null && !playthroughsPage
  // Dashboards centre their title and cards in the window.
  const puzzlesHome = puzzleView?.kind === 'dashboard'
  const openingsView = openingsPage(currentHash)
  const centeredPage = route.href === '#/dashboard' || thinkingView?.kind === 'home' || gamesHome || puzzlesHome ||
    openingsView === 'home' || (thinkingView?.kind === 'openings' && thinkingView.variation === null) ||
    (thinkingView?.kind === 'guide' && thinkingView.card === null)
  const pageTitle = reviewGame !== null ? 'Game Review'
    : thinkingView !== null ? THINKING_TITLES[thinkingView.kind]
      : gamesHome ? 'Games Dashboard'
        : puzzlesHome ? 'Puzzles Dashboard'
          : openingsView !== null ? OPENINGS_TITLES[openingsView]
            : repertoireView !== null ? (repertoireView.kind === 'list' ? 'Repertoires' : repertoireView.kind === 'trainer' ? 'Repertoire Trainer' : 'Repertoire')
            : explorerView !== null ? 'Explorer'
              : gameListView !== null ? gameList(gameListView).title
                : playthroughsPage ? 'Saved Playthroughs'
                  : route.label

  if (sessionQuery.error instanceof InstallKeyRequiredError) return <ReloadNeeded />
  return (
    <div className={styles.shell}>
      <header className={styles.appHeader}>
        <a
          className={styles.brand}
          href="#/dashboard"
          aria-label="Chess Tweek Dashboard"
          onClick={() => setNavigationOpen(false)}
        >
          <span className={styles.brandMark} aria-hidden="true">
            CT
          </span>
          <span>
            <strong>Chess Tweek</strong>
            <small>Analysis Studio</small>
          </span>
        </a>

        <button
          className={styles.navigationToggle}
          type="button"
          aria-label={navigationOpen ? 'Close navigation' : 'Open navigation'}
          aria-controls="primary-navigation"
          aria-expanded={navigationOpen}
          onClick={() => setNavigationOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={navigationOpen ? 'M5 5l14 14M19 5 5 19' : 'M4 7h16M4 12h16M4 17h16'} />
          </svg>
        </button>

        <nav
          ref={primaryNavigation}
          id="primary-navigation"
          className={styles.navigation}
          aria-label="Primary"
          data-open={navigationOpen}
        >
          <ul className={styles.navList}>
            {navigation.map((item) => {
              const sections = submenus[item.href] as (typeof submenus)[string] | undefined
              const current = item.href === route.href
              // A sub-menu shows while the item is hovered or holds focus, and in the compact menu.
              const expanded = sections !== undefined && (openMenu === item.href || navigationOpen)
              return (
                <li
                  key={item.href}
                  className={styles.navItem}
                  onMouseEnter={sections && (() => setOpenMenu(item.href))}
                  onMouseLeave={sections && (() => setOpenMenu(null))}
                  onFocus={sections && (() => {
                    if (escapedMenu.current !== item.href) setOpenMenu(item.href)
                  })}
                  onBlur={sections && ((event) => {
                    if (event.currentTarget.contains(event.relatedTarget)) return
                    escapedMenu.current = null
                    setOpenMenu(null)
                  })}
                  onKeyDown={sections && ((event) => {
                    if (event.key !== 'Escape' || openMenu !== item.href) return
                    escapedMenu.current = item.href
                    setOpenMenu(null)
                    event.currentTarget.querySelector('a')?.focus()
                  })}
                >
                  <a
                    className={styles.navLink}
                    href={item.link ?? item.href}
                    aria-current={current ? (sections !== undefined ? 'true' : 'page') : undefined}
                    aria-expanded={sections === undefined ? undefined : expanded}
                    onPointerDown={sections && ((event) => {
                      tapOpensMenu.current = event.pointerType === 'touch' && openMenu !== item.href && !navigationOpen
                    })}
                    onClick={(event) => {
                      if (sections && tapOpensMenu.current) {
                        // On touch there is no hover: the first tap shows the sections.
                        tapOpensMenu.current = false
                        event.preventDefault()
                        setOpenMenu(item.href)
                        return
                      }
                      setNavigationOpen(false)
                    }}
                  >
                    <NavIcon name={item.icon} />
                    <span>{item.label}</span>
                    {sections && <span className={styles.chevron} aria-hidden="true" />}
                  </a>
                  {sections && expanded && (
                    <ul className={styles.subNavigation} aria-label={item.label}>
                      {sections.map((section) => (
                        <li key={section.label}>
                          {section.href === null ? (
                            <span className={styles.subNavPlanned}>
                              {section.label} <small>Planned</small>
                            </span>
                          ) : (
                            <a
                              className={styles.subNavLink}
                              href={section.href}
                              aria-current={section.current ? 'page' : undefined}
                              onClick={() => {
                                setNavigationOpen(false)
                                setOpenMenu(null)
                              }}
                            >
                              {section.label}
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </nav>
      </header>

      <div className={styles.mainFrame}>
        <div className={styles.pageTitle} data-centered={centeredPage}>
          <h1>{pageTitle}</h1>
        </div>

        <main className={styles.workspace}>
          <div
            className={styles.workspaceStack}
            data-centered={centeredPage}
            data-wide={centeredPage || reviewGame !== null || thinkingView !== null || puzzleView !== null || explorerView !== null || studyView !== null || openingsView !== null || repertoireView !== null}
          >
            {route.href === '#/dashboard' && callbackNotice && (
              <CallbackBanner notice={callbackNotice} onDismiss={() => setCallbackNotice(null)} />
            )}
            {(route.href === SETTINGS && access !== 'connected') || (route.href === '#/dashboard' && session.kind !== 'connected') ? (
              <ConnectionPanel
                session={session}
                action={accountAction}
                error={accountError}
                onConnect={() => setAccountAction('connecting')}
                onLogout={logout}
                onRetry={retrySession}
              />
            ) : null}
            {route.href === '#/dashboard' && session.kind === 'connected' && (
              <section className={styles.accountStatus} aria-label="Lichess account">
                <span className={styles.accountIndicator} aria-hidden="true" />
                <p>Lichess · Connected as <strong>{session.account.username}</strong></p>
              </section>
            )}
            <PageFailure address={currentHash}>
            <Suspense fallback={<p className={styles.pageLoading} role="status">Opening the page…</p>}>
            {reviewGame !== null && access === 'connected' ? (
              <GameReview
                key={`${accountKey}:${gameKey(reviewGame)}:${reviewGame.ply ?? ''}`}
                game={reviewGame}
                initialPly={reviewGame.ply}
                onSessionFailure={handleCatalogSessionFailure}
              />
            ) : thinkingView !== null ? (
              <ThinkingPractice
                key={accountKey}
                connectionState={access}
                route={thinkingView}
                onSessionFailure={handleCatalogSessionFailure}
              />
            ) : puzzleView !== null ? (
              <PuzzleTraining
                accountId={access === 'connected' ? accountKey : null}
                connectionState={access}
                route={puzzleView}
                onSessionFailure={handleCatalogSessionFailure}
              />
            ) : route.href === '#/openings' && access === 'connected' && savedPlaythrough !== null ? (
              <SavedPlaythroughPage
                key={`${accountKey} ${savedPlaythrough}`}
                id={savedPlaythrough}
                onSessionFailure={handleCatalogSessionFailure}
              />
            ) : route.href === '#/openings' && access === 'connected' && studyView !== null ? (
              <OpeningStudy
                key={`${accountKey} ${studyHref(studyView)}`}
                route={studyView}
                onSessionFailure={handleCatalogSessionFailure}
              />
            ) : openingsView === 'home' ? (
              <OpeningsDashboard
                key={accountKey}
                connectionState={access}
                onSessionFailure={handleCatalogSessionFailure}
              />
            ) : openingsView === 'mine' && access === 'connected' ? (
              <OpeningNotes key={accountKey} onSessionFailure={handleCatalogSessionFailure} />
            ) : openingsView === 'studies' && access === 'connected' ? (
              <StudySourcesPanel key={accountKey} onSessionFailure={handleCatalogSessionFailure} />
            ) : repertoireView !== null && access === 'connected' ? (
              <Repertoires
                key={accountKey}
                route={repertoireView}
                onSessionFailure={handleCatalogSessionFailure}
              />
            ) : explorerView !== null && access === 'connected' ? (
              <Openings
                key={accountKey}
                explore={explorerView}
                onSessionFailure={handleCatalogSessionFailure}
              />
            ) : playthroughsPage && access === 'connected' ? (
              <SavedPlaythroughsPanel key={accountKey} onSessionFailure={handleCatalogSessionFailure} />
            ) : gameListView !== null || reviewGame !== null || playthroughsPage ? (
              // Without a connection these show the library's connection prompt.
              <GamesLibrary
                // A new account or list starts a fresh library: its own list, filters, and selection.
                key={`${accountKey} ${gameListView ?? 'all'}`}
                list={gameListView ?? 'all'}
                accountId={access === 'connected' ? accountKey : null}
                connectionState={access}
                onSessionFailure={handleCatalogSessionFailure}
              />
            ) : route.href === '#/games' ? (
              <GamesDashboard
                key={accountKey}
                connectionState={access}
                onSessionFailure={handleCatalogSessionFailure}
              />
            ) : route.href === SETTINGS && access === 'connected' ? (
              // What is set up, then you, your accounts, and the tools (docs/specs/platform-upgrade.md,
              // Parts 2.4 and 2.5).
              <>
                <SetupStatus
                  lichess={session.kind === 'connected'
                    ? { kind: 'connected', username: session.account.username }
                    : session}
                />
                {profile !== null && (
                  <ProfileSettings
                    profile={profile}
                    connectedLichess={session.kind === 'connected'
                      ? { id: session.account.id, username: session.account.username }
                      : null}
                  />
                )}
                <ConnectionPanel
                  session={session}
                  action={accountAction}
                  error={accountError}
                  onConnect={() => setAccountAction('connecting')}
                  onLogout={logout}
                  onRetry={retrySession}
                />
                <AdminChessCom onSessionFailure={handleCatalogSessionFailure} />
                <AdminGames
                  lichessUsername={session.kind === 'connected' ? session.account.username : null}
                  onSessionFailure={handleCatalogSessionFailure}
                />
                <AdminAutomaticAnalysis onSessionFailure={handleCatalogSessionFailure} />
                <AdminEngine onSessionFailure={handleCatalogSessionFailure} />
                <AdminPuzzleCorpus onSessionFailure={handleCatalogSessionFailure} />
              </>
            ) : route.href === '#/dashboard' ? (
              // The summary card on the left, the destination cards on the right.
              <div className={styles.dashboardLayout}>
                <DashboardSummary
                  key={`${accountKey}:summary`}
                  connectionState={access}
                  lichessRapid={session.kind !== 'connected'
                    ? 'stored'
                    : session.account.ratings.rapid === null
                      ? null
                      : { rating: session.account.ratings.rapid, updatedAt: session.account.ratingsCheckedAt }}
                  onSessionFailure={handleCatalogSessionFailure}
                />
                <MainDashboard
                  key={accountKey}
                  connectionState={access}
                  onSessionFailure={handleCatalogSessionFailure}
                />
              </div>
            ) : (
              <section className={styles.emptyState} aria-labelledby="workspace-title">
                <span className={styles.emptyStateIcon}>
                  <NavIcon name={route.icon} />
                </span>
                <p className={styles.eyebrow}>{route.emptyState.eyebrow}</p>
                <h2 id="workspace-title">{route.emptyState.title}</h2>
                <p>{route.emptyState.description}</p>
              </section>
            )}
            </Suspense>
            </PageFailure>
          </div>
        </main>
      </div>
    </div>
  )
}

function CallbackBanner({ notice, onDismiss }: { notice: CallbackNotice; onDismiss: () => void }) {
  const messages: Record<CallbackNotice, string> = {
    cancelled: 'Lichess connection was cancelled. Nothing changed.',
    invalid: 'The Lichess connection could not be completed. Start again to get a fresh authorization.',
    unavailable: 'Lichess was unavailable during connection. Please try again.',
  }

  return (
    <div
      className={styles.callbackBanner}
      data-state={notice === 'cancelled' ? 'neutral' : 'error'}
      role={notice === 'cancelled' ? 'status' : 'alert'}
    >
      <p>{messages[notice]}</p>
      <button type="button" onClick={onDismiss}>Dismiss</button>
    </div>
  )
}

function ConnectionPanel({
  session,
  action,
  error,
  onConnect,
  onLogout,
  onRetry,
}: {
  session: SessionState
  action: 'idle' | 'connecting' | 'logging-out'
  error: string | null
  onConnect: () => void
  onLogout: () => Promise<void>
  onRetry: () => void
}) {
  if (session.kind === 'checking') {
    return (
      <section className={styles.connectionPanel} aria-live="polite">
        <p className={styles.eyebrow}>Lichess account</p>
        <h2>Checking Lichess connection…</h2>
      </section>
    )
  }

  if (session.kind === 'unavailable') {
    return (
      <section className={styles.connectionPanel} aria-live="polite">
        <p className={styles.eyebrow}>Lichess account</p>
        <h2>Lichess is temporarily unavailable</h2>
        <p>Your local data is safe. Check your connection and try again.</p>
        <button className={styles.secondaryButton} type="button" onClick={onRetry}>
          Retry
        </button>
      </section>
    )
  }

  if (session.kind === 'disconnected') {
    return (
      <section className={styles.connectionPanel}>
        <p className={styles.eyebrow}>Lichess account</p>
        <h2>Connect your Lichess account</h2>
        <p>Optional: your puzzles, games, and openings work without it. Connecting adds Lichess game import, your ratings, the Masters and Lichess explorers, and studies. Chess Tweek keeps the credential out of browser code and local data.</p>
        <form method="post" action="/api/lichess/authorize" onSubmit={onConnect}>
          <button className={styles.primaryButton} type="submit" disabled={action === 'connecting'}>
            {action === 'connecting' ? 'Opening Lichess…' : 'Connect Lichess'}
          </button>
        </form>
        {error && <p className={styles.actionError} role="alert">{error}</p>}
      </section>
    )
  }

  return (
    <section className={styles.connectionPanel}>
      <p className={styles.eyebrow}>Lichess connected</p>
      <div className={styles.accountHeading}>
        <div>
          <h2>{session.account.username}</h2>
          <p>Read-only access to your account and puzzles</p>
        </div>
        <button
          className={styles.secondaryButton}
          type="button"
          disabled={action === 'logging-out'}
          onClick={() => void onLogout()}
        >
          {action === 'logging-out' ? 'Logging out…' : 'Log out'}
        </button>
      </div>
      {error && <p className={styles.actionError} role="alert">{error}</p>}
    </section>
  )
}

const ratingSpeeds: RatingSpeed[] = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence']

/** The browser has no install cookie, which loading the page sets. */
class InstallKeyRequiredError extends Error {
  constructor() {
    super('Reload Chess Tweek')
  }
}

/** Reads who is connected; a 503 means the session store cannot be read. */
async function readSession(signal: AbortSignal): Promise<SessionState> {
  const response = await fetch('/api/lichess/session', { credentials: 'same-origin', signal })
  if (response.status === 503) return { kind: 'unavailable' }
  if (response.status === 401 && await errorCode(response) === SERVER_ERROR.installKeyRequired) {
    throw new InstallKeyRequiredError()
  }
  if (!response.ok) throw new Error('Session request failed')
  const body: unknown = await response.json()
  return parseSession(body)
}

async function errorCode(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json()
    return isRecord(body) && typeof body.error === 'string' ? body.error : null
  } catch {
    return null
  }
}

/**
 * Shown instead of the app when the browser lacks the install cookie (platform upgrade Part 2.2).
 * Loading the page sets it, so this appears only if cookies were cleared while the app was open.
 */
function ReloadNeeded() {
  return (
    <main className={styles.reloadPage}>
      <section className={styles.connectionPanel} role="alert">
        <p className={styles.eyebrow}>Chess Tweek</p>
        <h2>Reload Chess Tweek</h2>
        <p>This page lost the cookie that lets it read your data. Reloading the page restores it.</p>
        <button className={styles.primaryButton} type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </section>
    </main>
  )
}

function parseSession(value: unknown): SessionState {
  if (!isRecord(value) || typeof value.connected !== 'boolean') {
    throw new Error('Invalid session response')
  }
  if (!value.connected && value.account === null) return { kind: 'disconnected' }
  if (!value.connected || !isRecord(value.account)) throw new Error('Invalid session response')

  const { account } = value
  if (
    !isBoundedText(account.id) ||
    !isBoundedText(account.username) ||
    !isRecord(account.ratings) ||
    !isInstant(account.ratingsCheckedAt)
  ) {
    throw new Error('Invalid account response')
  }

  const ratings = account.ratings
  if (
    !ratingSpeeds.every(
      (speed) =>
        ratings[speed] === null ||
        (typeof ratings[speed] === 'number' &&
          Number.isSafeInteger(ratings[speed]) &&
          ratings[speed] >= 0),
    )
  ) {
    throw new Error('Invalid ratings response')
  }

  return {
    kind: 'connected',
    account: {
      id: account.id,
      username: account.username,
      ratings: Object.fromEntries(ratingSpeeds.map((speed) => [speed, ratings[speed]])) as Record<
        RatingSpeed,
        number | null
      >,
      ratingsCheckedAt: account.ratingsCheckedAt,
    },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isInstant(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value))
}

function isBoundedText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64
}

function readCallbackNotice(): CallbackNotice | null {
  const result = new URLSearchParams(window.location.search).get('lichess')
  return result === 'cancelled' || result === 'invalid' || result === 'unavailable' ? result : null
}

/** Shows the replacement's address in place of a retired one, such as Puzzle Loop's. */
/** The current address for a retired one: Admin became Settings, and old Training addresses moved. */
function appRedirect(hash: string): string | null {
  return hash === '#/admin' ? SETTINGS : trainingRedirect(hash)
}

function followRedirect() {
  const target = appRedirect(window.location.hash)
  if (target !== null) window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${target}`)
}

function currentRoute() {
  const address = window.location.hash || '#/dashboard'
  const hash = appRedirect(address) ?? address
  if (currentReviewGame() !== null || gameListRoute(hash) !== null || hash === SAVED_PLAYTHROUGHS) {
    return navigation.find((item) => item.href === '#/games') ?? navigation[0]
  }
  if (currentThinkingRoute() !== null) {
    return navigation.find((item) => item.href === '#/training') ?? navigation[0]
  }
  if (currentPuzzleRoute() !== null) {
    return navigation.find((item) => item.href === '#/puzzles') ?? navigation[0]
  }
  if (openingsPage(hash) !== null || currentExplorerRoute() !== null || currentStudyRoute() !== null ||
      currentSavedPlaythrough() !== null || currentRepertoireRoute() !== null) {
    return navigation.find((item) => item.href === '#/openings') ?? navigation[0]
  }
  return navigation.find((item) => item.href === hash) ?? navigation[0]
}

/**
 * The game of a `#/games/{source}/{id}` review link, optionally at `/ply/{n}`, or null for any
 * other route.
 */
function currentReviewGame() {
  const match = /^#\/games\/([^/]+\/[^/]+?)(?:\/ply\/([1-9][0-9]{0,3}))?$/.exec(window.location.hash)
  if (match === null) return null
  const game = parseGameKey(match[1])
  const ply = match[2] === undefined ? null : Number(match[2])
  if (game === null || (ply !== null && ply > 1200)) return null
  return { ...game, ply }
}

/** The opening explorer's position, or null for any other route (including the Openings home). */
function currentExplorerRoute() {
  return parseExplorerRoute(window.location.hash)
}

/** The id of a saved playthrough's route, or null for any other route. */
function currentSavedPlaythrough() {
  return parseSavedPlaythroughRoute(window.location.hash)
}

/** The Repertoires list or one repertoire's Build view, or null for any other route. */
function currentRepertoireRoute() {
  return parseRepertoireRoute(window.location.hash)
}

/** The "Study this variation" position, or null for any other route. */
function currentStudyRoute() {
  return parseStudyRoute(window.location.hash)
}

/** The Puzzles dashboard or player route, or null for any other route. */
function currentPuzzleRoute() {
  return puzzleRoute(window.location.hash)
}

/** The Thinking Practice route, or null for any other route. */
function currentThinkingRoute() {
  return thinkingRoute(window.location.hash)
}

function NavIcon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    dashboard: <path d="M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z" />,
    training: <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zm3 0v16m3-12h5m-5 4h5" />,
    games: <path d="M8 4h8l-1 5 3 3v8H6v-8l3-3zm1 8h6m-7 4h8" />,
    reports: <path d="M6 3h9l3 3v15H6zm9 0v4h4M9 11h6m-6 4h6" />,
    puzzles: <path d="M9 4a3 3 0 1 1 6 0v3h3v4a3 3 0 1 0 0 6v3h-5v-3a3 3 0 1 0-6 0v3H3v-6h3a3 3 0 1 0 0-6H3V7h6z" />,
    openings: <path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zm16 0h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6zM6 9h3m-3 3h3m9-3h-3m3 3h-3" />,
    admin: <path d="M12 3 4 7v5c0 5 3.4 8 8 9 4.6-1 8-4 8-9V7zm0 5v5m0 3v.1" />,
  }

  return (
    <svg className={styles.navIcon} viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}
