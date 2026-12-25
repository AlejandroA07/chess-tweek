// The Lichess connection panels the Dashboard and Settings show, and the page shown instead of the
// app when the install cookie is missing. Moved from App.tsx.
import styles from './App.module.css'
import type { CallbackNotice, SessionState } from './session'

/** What the connection panel shows and does; the shell owns the state. */
export type ConnectionProps = {
  session: SessionState
  action: 'idle' | 'connecting' | 'logging-out'
  error: string | null
  onConnect: () => void
  onLogout: () => Promise<void>
  onRetry: () => void
}

export function CallbackBanner({ notice, onDismiss }: { notice: CallbackNotice; onDismiss: () => void }) {
  const messages: Record<CallbackNotice, string> = {
    cancelled: 'Lichess connection was cancelled. Nothing changed.',
    invalid: 'The Lichess connection could not be completed. Start again to get a fresh authorization.',
    unavailable: 'Lichess was unavailable during connection. Please try again.',
  }

  return (
    <div
      className={styles.callbackBanner}
      data-state={notice === 'cancelled' ? 'neutral' : 'error'}
      role={notice === 'cancelled' ? 'status' : 'alert'}
    >
      <p>{messages[notice]}</p>
      <button type="button" onClick={onDismiss}>Dismiss</button>
    </div>
  )
}

export function ConnectionPanel({ session, action, error, onConnect, onLogout, onRetry }: ConnectionProps) {
  if (session.kind === 'checking') {
    return (
      <section className={styles.connectionPanel} aria-live="polite">
        <p className={styles.eyebrow}>Lichess account</p>
        <h2>Checking Lichess connection…</h2>
      </section>
    )
  }

  if (session.kind === 'unavailable') {
    return (
      <section className={styles.connectionPanel} aria-live="polite">
        <p className={styles.eyebrow}>Lichess account</p>
        <h2>Lichess is temporarily unavailable</h2>
        <p>Your local data is safe. Check your connection and try again.</p>
        <button className={styles.secondaryButton} type="button" onClick={onRetry}>
          Try again
        </button>
      </section>
    )
  }

  if (session.kind === 'disconnected') {
    return (
      <section className={styles.connectionPanel}>
        <p className={styles.eyebrow}>Linked account (optional)</p>
        <h2>Connect your Lichess account</h2>
        <p>Your puzzles, games, and openings work without it. Connecting adds Lichess game import, your live rating, and the Lichess players&apos; statistics behind the explorer and repertoire coverage. Chess Tweek keeps the credential out of browser code and local data.</p>
        <form method="post" action="/api/lichess/authorize" onSubmit={onConnect}>
          <button className={styles.primaryButton} type="submit" disabled={action === 'connecting'}>
            {action === 'connecting' ? 'Opening Lichess…' : 'Connect Lichess'}
          </button>
        </form>
        {error && <p className={styles.actionError} role="alert">{error}</p>}
      </section>
    )
  }

  return (
    <section className={styles.connectionPanel}>
      <p className={styles.eyebrow}>Lichess connected</p>
      <div className={styles.accountHeading}>
        <div>
          <h2>{session.account.username}</h2>
          <p>Read-only access to your account and puzzles</p>
        </div>
        <button
          className={styles.secondaryButton}
          type="button"
          disabled={action === 'logging-out'}
          onClick={() => void onLogout()}
        >
          {action === 'logging-out' ? 'Logging out…' : 'Log out'}
        </button>
      </div>
      {error && <p className={styles.actionError} role="alert">{error}</p>}
    </section>
  )
}

/**
 * Shown instead of the app when the browser lacks the install cookie (platform upgrade Part 2.2).
 * Loading the page sets it, so this appears only if cookies were cleared while the app was open.
 */
export function ReloadNeeded() {
  return (
    <main className={styles.reloadPage}>
      <section className={styles.connectionPanel} role="alert">
        <p className={styles.eyebrow}>Chess Tweek</p>
        <h2>Reload Chess Tweek</h2>
        <p>This page lost the cookie that lets it read your data. Reloading the page restores it.</p>
        <button className={styles.primaryButton} type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </section>
    </main>
  )
}
