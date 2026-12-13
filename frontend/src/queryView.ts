import type { UseQueryResult } from '@tanstack/react-query'

/** What a page shows for one server read. */
export type QueryView<T> = { kind: 'loading' } | { kind: 'ready'; data: T } | { kind: 'error' }

/**
 * The page's view of a read, as pages showed it before TanStack Query:
 * - an error when the read failed and is not being tried again, unless the failure is a lost
 *   session (the shell takes over then, and the page keeps showing loading);
 * - the data once it has arrived, kept on screen while it is read again;
 * - loading otherwise, including while Try again reads once more.
 *
 * `keepDataOnError` keeps the last data on screen when a later read fails, for a progress poll
 * that simply tries again on its next tick.
 */
export function queryView<T>(
  query: UseQueryResult<T>,
  lostSession: boolean,
  options: { keepDataOnError?: boolean } = {},
): QueryView<T> {
  const keep = options.keepDataOnError === true && query.data !== undefined
  if (query.isError && !query.isFetching && !keep) return lostSession ? { kind: 'loading' } : { kind: 'error' }
  if (query.data !== undefined) return { kind: 'ready', data: query.data }
  return { kind: 'loading' }
}

/** A read's view whose failure says what went wrong, as pages with their own failures show it. */
export type FailureView<T, F> = { kind: 'loading' } | { kind: 'ready'; data: T } | { kind: 'failed'; failure: F }

/**
 * The view of a read whose failure the page classified: `failure` is what `useReadFailure`
 * returned, null for a lost session (the page keeps showing loading while the shell takes over).
 */
export function failureView<T, F>(query: UseQueryResult<T>, failure: F | null): FailureView<T, F> {
  const view = queryView(query, failure === null)
  if (view.kind !== 'error') return view
  return failure === null ? { kind: 'loading' } : { kind: 'failed', failure }
}
