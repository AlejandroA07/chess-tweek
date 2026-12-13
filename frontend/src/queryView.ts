import type { UseQueryResult } from '@tanstack/react-query'

/** What a page shows for one server read. */
export type QueryView<T> = { kind: 'loading' } | { kind: 'ready'; data: T } | { kind: 'error' }

/**
 * The page's view of a read, as pages showed it before TanStack Query: the data once it has
 * arrived, kept on screen if a later refresh fails (as a progress poll does); an error when the
 * read failed with nothing to show, unless the failure is a lost session (the shell takes over
 * then); and loading otherwise, including while Try again reads once more.
 */
export function queryView<T>(query: UseQueryResult<T>, lostSession: boolean): QueryView<T> {
  if (query.data !== undefined) return { kind: 'ready', data: query.data }
  if (query.isError && !query.isFetching && !lostSession) return { kind: 'error' }
  return { kind: 'loading' }
}
