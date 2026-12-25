import { describe, expect, it } from 'vitest'
import { EMPTY_CATALOG_FILTERS } from './gameCatalog'
import { originState, readOrigin } from './gameListOrigin'

describe('readOrigin', () => {
  it('reads back the list and filters it was given', () => {
    const origin = { list: 'all' as const, filters: { ...EMPTY_CATALOG_FILTERS, result: 'loss' as const } }
    expect(readOrigin(originState(origin))).toEqual(origin)
  })

  it('puts a list’s own condition back, so the filters cannot leave the list', () => {
    const read = (list: 'chesscom' | 'analyzed' | 'favorites') =>
      readOrigin(originState({ list, filters: EMPTY_CATALOG_FILTERS }))?.filters
    expect(read('chesscom')?.source).toBe('chesscom')
    expect(read('analyzed')?.analysis).toBe('analyzed')
    expect(read('favorites')?.favorite).toBe(true)
  })

  it.each([
    ['nothing', null],
    ['another state', { page: 2 }],
    ['an unknown list', { gameList: { list: 'reports', filters: EMPTY_CATALOG_FILTERS } }],
    ['missing filters', { gameList: { list: 'all' } }],
    ['a filter of the wrong kind', { gameList: { list: 'all', filters: { ...EMPTY_CATALOG_FILTERS, result: 3 } } }],
  ])('refuses %s', (_, state) => {
    expect(readOrigin(state)).toBeNull()
  })
})
