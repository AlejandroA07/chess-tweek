// Games: the dashboard, the game lists, practice games, saved playthroughs, and a game's review.
import { lazy } from 'react'
import { gameKey, parseGameKey } from '../../features/games/gameRef'
import { GAMES_HOME, PRACTICE_GAMES, SAVED_PLAYTHROUGHS, gameList, gameListRoute } from '../../features/games/gameLists'
import { IMPORTED } from '../../features/imported/importedRoutes'
import { useHashAddress, useShell, type PageHandle } from '../shell'
import { DashboardPage } from './DashboardPage'

const GameReview = lazy(() => import('../../features/games/GameReview').then((m) => ({ default: m.GameReview })))
const GamesDashboard = lazy(() => import('../../features/games/GamesDashboard').then((m) => ({ default: m.GamesDashboard })))
const GamesLibrary = lazy(() => import('../../features/games/GamesLibrary').then((m) => ({ default: m.GamesLibrary })))
const PracticeGamesPanel = lazy(() => import('../../features/practice/PracticeGames').then((m) => ({ default: m.PracticeGamesPanel })))
const SavedPlaythroughsPanel = lazy(() => import('../../features/openings/SavedPlaythroughs').then((m) => ({ default: m.SavedPlaythroughsPanel })))

/**
 * The game of a `#/games/{source}/{id}` review link, optionally at `/ply/{n}`, or null for any
 * other address.
 */
export function reviewRoute(hash: string) {
  const match = /^#\/games\/([^/]+\/[^/]+?)(?:\/ply\/([1-9][0-9]{0,3}))?$/.exec(hash)
  if (match === null) return null
  const game = parseGameKey(match[1])
  const ply = match[2] === undefined ? null : Number(match[2])
  if (game === null || (ply !== null && ply > 1200)) return null
  return { ...game, ply }
}

export const gamesHandle: PageHandle = {
  page: (hash) => {
    const list = gameListRoute(hash)
    const review = reviewRoute(hash)
    if (review !== null) {
      // An imported game belongs to the Imported page (docs/specs/imported-page.md, decision 3).
      return { section: review.source === 'import' ? IMPORTED : GAMES_HOME, title: 'Game Review', wide: true }
    }
    if (list !== null) return { section: GAMES_HOME, title: gameList(list).title }
    if (hash === PRACTICE_GAMES) return { section: GAMES_HOME, title: 'Practice Games' }
    if (hash === SAVED_PLAYTHROUGHS) return { section: GAMES_HOME, title: 'Saved Playthroughs' }
    if (hash === GAMES_HOME) return { section: GAMES_HOME, title: 'Games Dashboard', centered: true }
    return null
  },
}

export function GamesPage() {
  const { access, accountKey, onSessionFailure } = useShell()
  const hash = useHashAddress()
  const review = reviewRoute(hash)
  const list = gameListRoute(hash)
  const playthroughs = hash === SAVED_PLAYTHROUGHS
  const practice = hash === PRACTICE_GAMES
  if (review !== null && access === 'connected') {
    return (
      <GameReview
        key={`${accountKey}:${gameKey(review)}:${review.ply ?? ''}`}
        game={review}
        initialPly={review.ply}
        onSessionFailure={onSessionFailure}
      />
    )
  }
  if (playthroughs && access === 'connected') {
    return <SavedPlaythroughsPanel key={accountKey} onSessionFailure={onSessionFailure} />
  }
  if (practice && access === 'connected') return <PracticeGamesPanel key={accountKey} onSessionFailure={onSessionFailure} />
  if (list !== null || review !== null || playthroughs || practice) {
    // Until the local account is open, these show the library's waiting panel.
    return (
      <GamesLibrary
        // A new account or list starts a fresh library: its own list, filters, and selection.
        key={`${accountKey} ${list ?? 'all'}`}
        list={list ?? 'all'}
        accountId={access === 'connected' ? accountKey : null}
        connectionState={access}
        onSessionFailure={onSessionFailure}
      />
    )
  }
  if (hash === GAMES_HOME) return <GamesDashboard key={accountKey} connectionState={access} onSessionFailure={onSessionFailure} />
  return <DashboardPage />
}
