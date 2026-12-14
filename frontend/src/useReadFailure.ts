import { useEffect } from 'react'

/** The part of a query that says whether its last read failed and whether it is reading again. */
type ReadState = { error: unknown; isFetching: boolean }

/**
 * What a failed read shows, and the lost-session report it owes the shell.
 *
 * The pages' failure helpers classify an error and, for a lost session, call the shell's
 * `onSessionFailure` as they go. Here the helper runs twice: during render with the report
 * switched off, to learn what the page shows, and once per failure after render with the real
 * report. Rendering stays pure and each failure is reported exactly once.
 *
 * A failure is reported only once its read has finished. A page opened again keeps a cached
 * failure until its new read answers, and that old failure must not be reported a second time:
 * after Retry restored the session, it would take the shell straight back to the error.
 */
export function useReadFailure<Report, Failure>(
  read: ReadState,
  classify: (error: unknown, report: Report) => Failure,
  report: Report,
  silent: Report,
): Failure | null {
  const settled = read.isFetching ? null : read.error
  useEffect(() => {
    if (settled !== null && settled !== undefined) classify(settled, report)
  }, [settled, classify, report])
  const { error } = read
  return error === null || error === undefined ? null : classify(error, silent)
}

/** A session report that does nothing, for classifying an error during render. */
export function ignoreFailure() {}
