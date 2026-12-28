import { SETTINGS } from '../../shared/ui/settingsRoute'
import { EMPTY_CATALOG_FILTERS, type CatalogFilters } from './gameCatalog'

export type GameListKey = 'all' | 'lichess' | 'chesscom' | 'bot' | 'analyzed' | 'favorites'

export type GameList = {
  key: GameListKey
  title: string
  href: string
  /** One sentence for the Games Dashboard card. */
  detail: string
  /** The list's own condition: its filters start here and cannot leave it. */
  baseline: CatalogFilters
  /** The games' name in counts, for example "Lichess games". */
  noun: string
  /** What an empty list says, and where it sends the owner. */
  empty: { text: string; href: string; action: string }
}

/** Games come from Settings: what an empty list of stored games says. */
const GET_GAMES = {
  text: 'Games are stored on this Mac when you get them from Lichess or Chess.com in Settings.',
  href: SETTINGS,
  action: 'Get games in Settings',
}

export const GAMES_HOME = '#/games'
/** Games saved in Practice positions, after the lists (docs/specs/bot-games.md, decision 14). */
export const PRACTICE_GAMES = '#/games/practice'
/** Saved playthroughs have their own Games page, after the lists. */
export const SAVED_PLAYTHROUGHS = '#/games/playthroughs'

/** The Games lists, in the dashboard's and the sub-menu's order. */
export const GAME_LISTS: GameList[] = [
  {
    key: 'all',
    title: 'All Games',
    href: '#/games/all',
    detail: 'Every stored game from Lichess, Chess.com, and Play Stockfish, newest first, with filters, favorites, and analysis.',
    baseline: EMPTY_CATALOG_FILTERS,
    noun: 'stored games',
    empty: {
      ...GET_GAMES,
      text: 'Games are stored on this Mac when you get them from Lichess or Chess.com in Settings, or finish one in Play Stockfish.',
    },
  },
  {
    key: 'lichess',
    title: 'Lichess Games',
    href: '#/games/lichess',
    detail: 'Only your Lichess games, with the same filters, favorites, and analysis.',
    baseline: { ...EMPTY_CATALOG_FILTERS, source: 'lichess' },
    noun: 'Lichess games',
    empty: GET_GAMES,
  },
  {
    key: 'chesscom',
    title: 'Chess.com Games',
    href: '#/games/chesscom',
    detail: 'Only your Chess.com games, with the same filters, favorites, and analysis.',
    baseline: { ...EMPTY_CATALOG_FILTERS, source: 'chesscom' },
    noun: 'Chess.com games',
    empty: GET_GAMES,
  },
  {
    key: 'bot',
    title: 'Bot Games',
    href: '#/games/bot',
    detail: 'Your finished games against Stockfish, with the same filters, favorites, and analysis. They count in no rating.',
    baseline: { ...EMPTY_CATALOG_FILTERS, source: 'bot' },
    noun: 'bot games',
    empty: {
      text: 'A game appears here once you finish it in Play Stockfish.',
      href: '#/training/thinking/play',
      action: 'Play Stockfish',
    },
  },
  {
    key: 'analyzed',
    title: 'Reviewed Games',
    href: '#/games/analyzed',
    detail: 'The games you analyzed, with their errors, and a tag once you solved all their puzzles.',
    baseline: { ...EMPTY_CATALOG_FILTERS, analysis: 'analyzed' },
    noun: 'reviewed games',
    empty: {
      text: 'A game appears here once Stockfish has analyzed it: open the game and choose Analyze.',
      href: '#/games/all',
      action: 'Open All Games',
    },
  },
  {
    key: 'favorites',
    title: 'Favorite Games',
    href: '#/games/favorites',
    detail: 'The games you starred, wherever you played them, with the same filters and analysis.',
    baseline: { ...EMPTY_CATALOG_FILTERS, favorite: true },
    noun: 'favorite games',
    empty: {
      text: 'Star a game on its card to keep it here.',
      href: '#/games/all',
      action: 'Open All Games',
    },
  },
]

/** The Games list a hash opens, or null for any other route. */
export function gameListRoute(hash: string): GameListKey | null {
  return GAME_LISTS.find((list) => list.href === hash)?.key ?? null
}

export function gameList(key: GameListKey): GameList {
  return GAME_LISTS.find((list) => list.key === key)!
}

/** "1 Lichess game", "12 Lichess games", or "No Lichess games yet". */
export function gameCountText(count: number, noun: string) {
  if (count === 0) return `No ${noun} yet`
  return count === 1 ? `1 ${noun.replace(/games$/, 'game')}` : `${count} ${noun}`
}
