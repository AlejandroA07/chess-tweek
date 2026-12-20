// The home Dashboard: the Lichess connection, the summary card, and the destination cards. Also
// shown for an address that names no page.
import styles from '../App.module.css'
import { CallbackBanner, ConnectionPanel } from '../AccountPanels'
import { DashboardSummary } from '../DashboardSummary'
import { MainDashboard } from '../MainDashboard'
import { useShell } from '../shell'

export function DashboardPage() {
  const { access, accountKey, session, onSessionFailure, connection, callbackNotice, dismissCallbackNotice } = useShell()
  return (
    <>
      {callbackNotice && <CallbackBanner notice={callbackNotice} onDismiss={dismissCallbackNotice} />}
      {session.kind !== 'connected' && <ConnectionPanel {...connection} />}
      {session.kind === 'connected' && (
        <section className={styles.accountStatus} aria-label="Lichess account">
          <span className={styles.accountIndicator} aria-hidden="true" />
          <p>Lichess · Connected as <strong>{session.account.username}</strong></p>
        </section>
      )}
      {/* The summary card on the left, the destination cards on the right. */}
      <div className={styles.dashboardLayout}>
        <DashboardSummary
          key={`${accountKey}:summary`}
          connectionState={access}
          lichessRapid={session.kind !== 'connected'
            ? 'stored'
            : session.account.ratings.rapid === null
              ? null
              : { rating: session.account.ratings.rapid, updatedAt: session.account.ratingsCheckedAt }}
          onSessionFailure={onSessionFailure}
        />
        <MainDashboard key={accountKey} connectionState={access} onSessionFailure={onSessionFailure} />
      </div>
    </>
  )
}
