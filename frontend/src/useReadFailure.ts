import { useEffect } from 'react'

/**
 * What a failed read shows, and the lost-session report it owes the shell.
 *
 * The pages' failure helpers classify an error and, for a lost session, call the shell's
 * `onSessionFailure` as they go. Here the helper runs twice: during render with the report
 * switched off, to learn what the page shows, and once per failure after render with the real
 * report. Rendering stays pure and each failure is reported exactly once.
 */
export function useReadFailure<Report, Failure>(
  error: unknown,
  classify: (error: unknown, report: Report) => Failure,
  report: Report,
  silent: Report,
): Failure | null {
  useEffect(() => {
    if (error !== null && error !== undefined) classify(error, report)
  }, [error, classify, report])
  return error === null || error === undefined ? null : classify(error, silent)
}

/** A session report that does nothing, for classifying an error during render. */
export function ignoreFailure() {}
