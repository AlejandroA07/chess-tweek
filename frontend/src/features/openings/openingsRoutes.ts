// The Openings addresses and how a hash reads as an Openings page. Kept apart from the pages,
// so the shell can read routes without loading the pages' code.
import { REPERTOIRES } from './repertoireRoutes'

export const OPENINGS_HOME = '#/openings'
export const EXPLORER = '#/openings/explore'
export const MY_OPENINGS = '#/openings/mine'
export const STUDIES = '#/openings/studies'

/** The Openings sub-menu, in the dashboard's card order. */
export const OPENINGS_SECTIONS: { label: string; href: string }[] = [
  { label: 'Openings Dashboard', href: OPENINGS_HOME },
  // Until notes and studies move to Training's Explorer (docs/specs/explorer.md, part 3).
  { label: 'Old Explorer', href: EXPLORER },
  { label: 'My Openings', href: MY_OPENINGS },
  { label: 'Studies', href: STUDIES },
  { label: 'Repertoires', href: REPERTOIRES },
]

/** The page of one opening on My Openings, `#/openings/mine/{key}`. */
export function openingCardHref(key: string) {
  return `${MY_OPENINGS}/${key}`
}

/** The opening's key in `#/openings/mine/{key}`, or null for any other route. */
export function parseOpeningCardRoute(hash: string): string | null {
  return /^#\/openings\/mine\/([A-Za-z0-9_-]{1,120})$/.exec(hash)?.[1] ?? null
}

/** The Openings page of a hash that is not an explorer, study, or playthrough route, or null. */
export function openingsPage(hash: string): 'home' | 'mine' | 'studies' | null {
  if (hash === OPENINGS_HOME) return 'home'
  if (hash === MY_OPENINGS) return 'mine'
  if (hash === STUDIES) return 'studies'
  return null
}

/** The route of a saved playthrough, `#/openings/playthrough/{id}`. */
export function savedPlaythroughHref(id: number) {
  return `#/openings/playthrough/${id}`
}

/** The saved playthrough's id in `#/openings/playthrough/{id}`, or null for any other route. */
export function parseSavedPlaythroughRoute(hash: string): number | null {
  const match = /^#\/openings\/playthrough\/([1-9][0-9]{0,15})$/.exec(hash)
  if (match === null) return null
  const id = Number(match[1])
  return Number.isSafeInteger(id) ? id : null
}
