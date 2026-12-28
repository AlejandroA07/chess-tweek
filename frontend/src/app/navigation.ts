// The header's destinations and their sub-menus. Moved from App.tsx.
import { GAME_LISTS, GAMES_HOME, PRACTICE_GAMES, SAVED_PLAYTHROUGHS } from '../features/games/gameLists'
import { IMPORTED } from '../features/imported/importedRoutes'
import { SETTINGS } from '../shared/ui/settingsRoute'
import { GUIDED_GAME } from '../features/practice/guidedGameRoute'
import { GUIDED, OPENINGS_PUZZLES, PLAY_A_GAME, TACTIC_PATTERNS, THINKING_HOME, WOODPECKER, type ThinkingRoute } from '../features/practice/trainingRoutes'
import type { IconName } from './NavIcon'

/** `href` identifies the section; `link`, when set, is where its header link leads. */
export type Destination = { href: string; link?: string; icon: IconName; label: string }

export const DASHBOARD = '#/dashboard'

export const navigation: Destination[] = [
  {
    href: DASHBOARD,
    icon: 'dashboard',
    label: 'Dashboard',
  },
  {
    href: '#/training',
    link: THINKING_HOME,
    icon: 'training',
    label: 'Training',
  },
  {
    href: '#/games',
    icon: 'games',
    label: 'Games',
  },
  {
    href: '#/puzzles',
    icon: 'puzzles',
    label: 'Puzzles',
  },
  {
    href: '#/openings',
    icon: 'openings',
    label: 'Openings',
  },
  {
    href: IMPORTED,
    icon: 'imported',
    label: 'Imported',
  },
  {
    href: SETTINGS,
    icon: 'admin',
    label: 'Settings',
  },
]

/** Each Training screen's page title: the dashboard or the mode's own name. */
export const THINKING_TITLES: Record<ThinkingRoute['kind'], string> = {
  home: 'Training Dashboard',
  game: 'Practice positions',
  play: 'Play Stockfish',
  guided: 'Guided Reasoning',
  openings: 'Openings Puzzles',
  families: 'Tactic patterns',
  woodpecker: 'Woodpecker',
}

/**
 * The Training sub-menu, in the Training dashboard's card order. `kinds` are the Thinking Practice
 * screens a section covers.
 */
export const TRAINING_SECTIONS: { label: string; href: string; kinds: ThinkingRoute['kind'][] }[] = [
  { label: 'Training Dashboard', href: THINKING_HOME, kinds: ['home'] },
  { label: 'Practice positions', href: GUIDED_GAME, kinds: ['game'] },
  { label: 'Play Stockfish', href: PLAY_A_GAME, kinds: ['play'] },
  { label: 'Guided Reasoning', href: GUIDED, kinds: ['guided'] },
  { label: 'Openings Puzzles', href: OPENINGS_PUZZLES, kinds: ['openings'] },
  { label: 'Tactic patterns', href: TACTIC_PATTERNS, kinds: ['families'] },
  { label: 'Woodpecker', href: WOODPECKER, kinds: ['woodpecker'] },
]

/** Each Openings page's title; explorer positions are titled "Explorer". */
export const OPENINGS_TITLES = { home: 'Openings Dashboard', mine: 'My Openings', studies: 'Studies' } as const

/** The Games sub-menu: the Games Dashboard, each games list, then Practice Games and Saved Playthroughs. */
export const GAMES_SECTIONS: { label: string; href: string }[] = [
  { label: 'Games Dashboard', href: GAMES_HOME },
  ...GAME_LISTS.map((list) => ({ label: list.title, href: list.href })),
  { label: 'Practice Games', href: PRACTICE_GAMES },
  { label: 'Saved Playthroughs', href: SAVED_PLAYTHROUGHS },
]

/** The destination whose address is `href`; every page belongs to one. */
export function destination(href: string): Destination {
  const found = navigation.find((item) => item.href === href)
  if (found === undefined) throw new Error(`No destination ${href}`)
  return found
}
