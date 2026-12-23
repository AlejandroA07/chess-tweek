import { useCallback, useEffect, useState } from 'react'
import styles from './AdminChessCom.module.css'
import {
  AutomaticAnalysisError,
  requestAutomaticStatus,
  startAutomaticAnalysis,
  stopAutomaticAnalysis,
  type AutomaticStatus,
} from './automaticAnalysis'

/** How often the status is read again while the run is on. */
export const AUTOMATIC_POLL_MS = 3_000

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; status: AutomaticStatus }
  | { kind: 'error' }

/**
 * Admin's "Automatic analysis" section: turns on the unattended analysis of the owner's moves in
 * every Chess.com game, and shows how far it has come.
 */
export function AdminAutomaticAnalysis({
  onSessionFailure,
}: {
  onSessionFailure: (failure: 'not_connected') => void
}) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [changing, setChanging] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const fail = useCallback((error: unknown) => {
    if (error instanceof AutomaticAnalysisError && error.failure === 'not_connected') {
      onSessionFailure('not_connected')
      return true
    }
    return false
  }, [onSessionFailure])

  useEffect(() => {
    const controller = new AbortController()
    requestAutomaticStatus(controller.signal)
      .then((status) => setState({ kind: 'ready', status }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        if (!fail(error)) setState({ kind: 'error' })
      })
    return () => controller.abort()
  }, [attempt, fail])

  const on = state.kind === 'ready' && isOn(state.status)

  useEffect(() => {
    if (!on) return
    const timer = window.setTimeout(() => setAttempt((value) => value + 1), AUTOMATIC_POLL_MS)
    return () => window.clearTimeout(timer)
  }, [on, state])

  const change = async (turnOn: boolean) => {
    setChanging(true)
    setMessage(null)
    try {
      const status = turnOn ? await startAutomaticAnalysis() : await stopAutomaticAnalysis()
      setState({ kind: 'ready', status })
    } catch (error: unknown) {
      if (fail(error)) return
      setMessage(error instanceof AutomaticAnalysisError && error.failure === 'busy'
        ? 'Another Lichess account is running automatic analysis.'
        : `Automatic analysis could not be turned ${turnOn ? 'on' : 'off'}. Try again.`)
    } finally {
      setChanging(false)
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="automatic-analysis-title">
      <p className={styles.eyebrow}>Analysis</p>
      <h2 id="automatic-analysis-title">Automatic analysis</h2>
      <p className={styles.muted}>
        Analyzes your moves in every Chess.com game, newest first, one game at a time. To keep
        your Mac cool it uses one Stockfish thread at low priority, rests a minute between games,
        and gives way whenever you use the engine. It is off each time Chess Tweek starts.
      </p>

      {state.kind === 'loading' && (
        <p className={styles.muted} aria-live="polite">Checking automatic analysis…</p>
      )}

      {state.kind === 'error' && (
        <div role="alert">
          <h3 className={styles.subheading}>Automatic analysis could not be checked</h3>
          <p className={styles.muted}>Check the local backend and try again.</p>
          <button className={styles.secondaryButton} type="button" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </button>
        </div>
      )}

      {state.kind === 'ready' && (
        <>
          <p className={styles.muted} aria-live="polite">
            <strong>{stateText(state.status)}</strong>{' '}
            {progressText(state.status)}
          </p>
          <div className={styles.actions}>
            {on ? (
              <button
                className={styles.secondaryButton}
                type="button"
                disabled={changing}
                onClick={() => void change(false)}
              >
                {changing ? 'Turning Off…' : 'Turn Off'}
              </button>
            ) : (
              <button
                className={styles.primaryButton}
                type="button"
                disabled={changing || state.status.eligible === state.status.analyzed}
                onClick={() => void change(true)}
              >
                {changing ? 'Turning On…' : 'Turn On'}
              </button>
            )}
          </div>
          {message !== null && <p className={styles.muted} role="alert">{message}</p>}
        </>
      )}
    </section>
  )
}

function isOn(status: AutomaticStatus) {
  return status.state === 'analyzing' || status.state === 'waiting'
}

function time(date: Date) {
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

function stateText(status: AutomaticStatus) {
  switch (status.state) {
    case 'off':
      return 'Off.'
    case 'analyzing':
      return `On: analyzing Chess.com game ${status.currentGameId ?? ''}${passText(status)}.`
    case 'waiting':
      if (status.waitReason === 'owner_using_engine') {
        return `On: waiting while you use the engine${status.resumesAt ? `, until about ${time(status.resumesAt)}` : ''}.`
      }
      return `On: resting between games${status.resumesAt ? ` until ${time(status.resumesAt)}` : ''}.`
    case 'finished':
      return status.skipped > 0
        ? `Finished. ${status.skipped} ${status.skipped === 1 ? 'game' : 'games'} could not be analyzed.`
        : 'Finished.'
    case 'halted':
      return problemText(status)
  }
}

function passText(status: AutomaticStatus) {
  if (status.total === 0) return ''
  if (status.pass === 'quick') return `, move ${status.judged} of ${status.total}`
  if (status.pass === 'deep') return `, checking doubtful move ${status.judged} of ${status.total}`
  return ''
}

function problemText(status: AutomaticStatus) {
  switch (status.problem) {
    case 'engine_unavailable':
      return 'Stopped: Stockfish could not be started. Test the engine below, then turn this on again.'
    case 'no_profile':
      return 'Stopped: run the engine benchmark below first, then turn this on again.'
    case 'profile_outdated':
      return 'Stopped: Stockfish changed since the benchmark. Run the benchmark below again.'
    case 'engine_failed':
      return 'Stopped: Stockfish failed on several games in a row.'
    case 'storage_failed':
    case null:
      return 'Stopped: the results could not be saved.'
  }
}

function progressText(status: AutomaticStatus) {
  if (status.eligible === 0) return 'There are no Chess.com games to analyze yet. Get them above.'
  const skipped = status.skipped > 0 && status.state !== 'finished'
    ? ` ${status.skipped} skipped in this run.`
    : ''
  return `${status.analyzed} of ${status.eligible} Chess.com games have your moves analyzed.${skipped}`
}
