// Shown in place of a page while the local account opens, or when it cannot be read. No page
// waits for Lichess or Chess.com (docs/specs/no-account-needed.md, rule 1).
import styles from './Panel.module.css'
import { reloadPage } from './reloadPage'

/**
 * Whether the pages can read the local account's data: `checking` while it opens, `connected`
 * once it is open, `unavailable` when it cannot be read. It says nothing about Lichess.
 */
export type AccountAccess = 'checking' | 'connected' | 'unavailable'

export function AccountPending({ access }: { access: Exclude<AccountAccess, 'connected'> }) {
  if (access === 'checking') {
    return (
      <section className={styles.panel} aria-live="polite">
        <h2>Opening your data…</h2>
      </section>
    )
  }
  return (
    <section className={styles.panel} role="alert">
      <h2>Your data could not be opened</h2>
      <p>Nothing was changed. If trying again does not help, restart Chess Tweek.</p>
      <div className={styles.notice}><button type="button" onClick={reloadPage}>Try again</button></div>
    </section>
  )
}
