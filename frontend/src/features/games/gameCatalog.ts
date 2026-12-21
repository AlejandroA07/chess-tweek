import type { CatalogResponse, GameCard, GameOutcome, PlayerColor } from '../../shared/api/apiTypes'
import { isGameRef, type GameSource } from './gameRef'
import { errorCode } from '../../shared/api/responseErrorCode'

/**
 * A game card, as the generated `GameCard` describes it (spec 5.4). The card is an API record whose
 * fixed values are plain strings in Java, so their unions are named here.
 */
export type CatalogGame = Omit<GameCard, 'source' | 'result' | 'ownerColor' | 'opponent' | 'analysis'> & {
  source: GameSource
  result: GameOutcome
  ownerColor: PlayerColor
  opponent: Omit<GameCard['opponent'], 'type'> & { type: 'human' | 'bot' | 'lichess_ai' | 'anonymous' }
  analysis: Omit<GameCard['analysis'], 'status'> & { status: 'not_analyzed' | 'analyzed' | 'unsupported_variant' }
}

export type AnalysisVersionSummary = NonNullable<GameCard['analysis']['myMoves']>

export type CatalogPage = {
  total: number
  offset: number
  limit: number
  games: CatalogGame[]
}

export type CatalogFilters = {
  source: '' | GameSource
  result: '' | 'win' | 'loss' | 'draw'
  color: '' | 'white' | 'black'
  opening: string
  opponent: '' | 'human' | 'lichess_ai' | 'bot' | 'anonymous'
  speed: '' | 'ultraBullet' | 'bullet' | 'blitz' | 'rapid' | 'classical' | 'correspondence'
  from: string
  to: string
  /** Eligible is not offered as a field; it narrows Select All Filtered to games that can be analyzed. */
  analysis: '' | 'analyzed' | 'not_analyzed' | 'eligible'
  /** Only starred games; not a field, it is the Favorite Games list's own condition. */
  favorite: boolean
  sort: 'newest' | 'oldest'
}

export const EMPTY_CATALOG_FILTERS: CatalogFilters = {
  source: '',
  result: '',
  color: '',
  opening: '',
  opponent: '',
  speed: '',
  from: '',
  to: '',
  analysis: '',
  favorite: false,
  sort: 'newest',
}

/** How many fields narrow the catalog; the sort order does not narrow it. */
export function activeFilterCount(filters: CatalogFilters): number {
  return (Object.keys(filters) as (keyof CatalogFilters)[])
    .filter((key) => key !== 'sort' && filters[key] !== '' && filters[key] !== false)
    .length
}

export type CatalogFailure = 'not_connected' | 'session_unavailable' | 'catalog_unavailable'

export class CatalogRequestError extends Error {
  constructor(readonly failure: CatalogFailure) {
    super(failure)
  }
}

/** `B12 · Caro-Kann Defense`, or just the ECO code when the name is unknown. */
export function openingLabel(opening: { eco: string; name: string | null }): string {
  return opening.name === null ? opening.eco : `${opening.eco} · ${opening.name}`
}

/** The site's name as shown in the interface. */
export function sourceLabel(source: GameSource): string {
  return source === 'chesscom' ? 'Chess.com' : 'Lichess'
}

export const CATALOG_PAGE_SIZE = 50
const PAGE_SIZE = CATALOG_PAGE_SIZE

export async function requestCatalog(
  offset: number,
  signal: AbortSignal,
  filters: CatalogFilters = EMPTY_CATALOG_FILTERS,
): Promise<CatalogPage> {
  return requestCatalogPage(offset, PAGE_SIZE, signal, filters)
}

export async function requestEligibleSelectionTotal(
  signal: AbortSignal,
  filters: CatalogFilters,
): Promise<number> {
  // Analyzed and not-yet-analyzed games are always analysis-eligible.
  const page = await requestCatalogPage(0, 1, signal, { ...filters, analysis: filters.analysis || 'eligible' })
  return page.total
}

/** How many stored games match the filters, without loading a page of them. */
export async function requestCatalogTotal(signal: AbortSignal, filters: CatalogFilters): Promise<number> {
  const page = await requestCatalogPage(0, 1, signal, filters)
  return page.total
}

async function requestCatalogPage(
  offset: number,
  limit: number,
  signal: AbortSignal,
  filters: CatalogFilters,
): Promise<CatalogPage> {
  const parameters = new URLSearchParams({ offset: offset.toString(), limit: limit.toString() })
  if (filters.source) parameters.set('source', filters.source)
  if (filters.result) parameters.set('result', filters.result)
  if (filters.color) parameters.set('color', filters.color)
  if (filters.opening) parameters.set('opening', filters.opening)
  if (filters.opponent) parameters.set('opponent', filters.opponent)
  if (filters.speed) parameters.set('speed', filters.speed)
  if (filters.from) parameters.set('from', filters.from)
  if (filters.to) parameters.set('to', filters.to)
  if (filters.analysis) parameters.set('analysis', filters.analysis)
  if (filters.favorite) parameters.set('favorite', 'true')
  if (filters.sort === 'oldest') parameters.set('sort', filters.sort)
  const response = await fetch(`/api/games?${parameters}`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!response.ok) {
    const error = await errorCode(response)
    if (response.status === 401 || error === 'not_connected') {
      throw new CatalogRequestError('not_connected')
    }
    if (error === 'session_unavailable') {
      throw new CatalogRequestError('session_unavailable')
    }
    throw new CatalogRequestError('catalog_unavailable')
  }
  const page = await response.json() as CatalogResponse
  return { ...page, games: page.games.map(parseGame) }
}

/**
 * A game card as the interface reads it. The page links to the game, so its reference is checked
 * before it becomes a path.
 */
export function parseGame(value: GameCard): CatalogGame {
  if (!isGameRef(value.source, value.id)) throw new Error('Invalid game reference')
  return value as CatalogGame
}
