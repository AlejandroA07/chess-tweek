import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '../../test/render'
import { ignoreFailure, useReadFailure } from './useReadFailure'

/** Reports every error as a lost session and returns null, as the pages' helpers do for one. */
function lostSession(error: unknown, report: (failure: 'session_unavailable') => void) {
  if (error instanceof Error) report('session_unavailable')
  return null
}

describe('useReadFailure', () => {
  it('reports a failure once its read has finished, and only once', () => {
    const report = vi.fn()
    const error = new Error('lost')
    const { rerender } = renderHook(
      ({ read }) => useReadFailure(read, lostSession, report, ignoreFailure),
      { initialProps: { read: { error, isFetching: false } } },
    )
    expect(report).toHaveBeenCalledTimes(1)
    expect(report).toHaveBeenCalledWith('session_unavailable')

    rerender({ read: { error, isFetching: false } })
    expect(report).toHaveBeenCalledTimes(1)
  })

  it('does not report a cached failure while its page reads again', () => {
    // A page opened again after Retry restored the session: the old failure is still cached
    // while the new read runs, and must not take the shell back to the error.
    const report = vi.fn()
    const reading: { read: { error: Error | null; isFetching: boolean } } = {
      read: { error: new Error('lost earlier'), isFetching: true },
    }
    const { rerender } = renderHook(
      ({ read }) => useReadFailure(read, lostSession, report, ignoreFailure),
      { initialProps: reading },
    )
    expect(report).not.toHaveBeenCalled()

    rerender({ read: { error: null, isFetching: false } })
    expect(report).not.toHaveBeenCalled()
  })

  it('reports a new failure from the read that ran again', () => {
    const report = vi.fn()
    const cached = new Error('lost earlier')
    const { rerender } = renderHook(
      ({ read }) => useReadFailure(read, lostSession, report, ignoreFailure),
      { initialProps: { read: { error: cached, isFetching: true } } },
    )
    rerender({ read: { error: new Error('lost again'), isFetching: false } })
    expect(report).toHaveBeenCalledTimes(1)
  })

  it('classifies during render without reporting', () => {
    const report = vi.fn()
    const classify = vi.fn((error: unknown, sink: () => void) => {
      sink()
      return error instanceof Error ? error.message : null
    })
    const { result } = renderHook(() =>
      useReadFailure({ error: new Error('refused'), isFetching: true }, classify, report, ignoreFailure))
    expect(result.current).toBe('refused')
    expect(report).not.toHaveBeenCalled()
  })
})
