import styles from './DashboardCards.module.css'
import panelStyles from './Panel.module.css'
import { Link } from 'react-router'
import { routePath } from './routePath'

/** One card's status line: still loading, a sentence, or a failure to load. */
export type CardStatus = { kind: 'loading' } | { kind: 'ready'; text: string } | { kind: 'failed' }

type ConnectionState = 'checking' | 'disconnected' | 'connected' | 'unavailable'

/**
 * A card's status for the Lichess connection: its own status while connected, loading while the
 * connection is checked, a failure while the connection service is unavailable, and null (the
 * dashboard's "Connect Lichess" line) only when Lichess is disconnected.
 */
export function connectedStatus(connectionState: ConnectionState, status: CardStatus): CardStatus | null {
  if (connectionState === 'connected') return status
  if (connectionState === 'checking') return { kind: 'loading' }
  if (connectionState === 'unavailable') return { kind: 'failed' }
  return null
}

type SessionFailure = 'not_connected' | 'session_unavailable'

/**
 * Shows one card's request as loading, then its sentence, or a failure. A cancelled request
 * changes nothing; a lost or unavailable session, as `sessionFailureOf` reads it, is reported.
 */
export function settleCardStatus<T>(
  request: Promise<T>,
  set: (status: CardStatus) => void,
  text: (value: T) => string,
  sessionFailureOf: (error: unknown) => SessionFailure | null,
  onSessionFailure: (failure: SessionFailure) => void,
) {
  set({ kind: 'loading' })
  request
    .then((value) => set({ kind: 'ready', text: text(value) }))
    .catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return
      const failure = sessionFailureOf(error)
      if (failure !== null) onSessionFailure(failure)
      set({ kind: 'failed' })
    })
}

export type DashboardCard = {
  title: string
  detail: string
  href: string
  /** Null while disconnected: the card then says what the status needs. */
  status: CardStatus | null
}

/**
 * The cards of a dashboard (Training, Games): each a title, a description, a status line, and the
 * same full-width "Open" action, all the same size.
 */
export function DashboardCards({
  label,
  cards,
  disconnectedText,
  columns,
  compact = false,
  heading,
  onRetry,
}: {
  label: string
  cards: DashboardCard[]
  /** The status line while the Lichess connection is missing. */
  disconnectedText: string
  /** A fixed number across, whatever the number of cards (Dashboard: three, then two centred). */
  columns?: 2 | 3
  /** Smaller cards that share out the height they are given, so a set of them fits the window. */
  compact?: boolean
  /**
   * A hidden second-level heading over the cards, for a page whose title is the only heading above
   * them: the cards' own titles are third-level, and the outline should not skip a level
   * (docs/specs/accessibility.md).
   */
  heading?: string
  /**
   * Reads the failed statuses again; with it, a failed card offers Try again under the cards
   * (docs/specs/screen-states.md). Left out while the Lichess connection is unavailable: the
   * connection panel offers its own Try again.
   */
  onRetry?: () => void
}) {
  const failed = cards.some((card) => card.status?.kind === 'failed')
  return (<>
    {heading !== undefined && <h2 className={styles.visuallyHidden}>{heading}</h2>}
    {/* Three across when the cards come in threes, otherwise two; a short last row sits centred. */}
    <ul
      className={styles.grid}
      aria-label={label}
      data-columns={columns ?? (cards.length % 3 === 0 ? 3 : 2)}
      data-compact={compact || undefined}
    >
      {cards.map((card) => (
        <li key={card.href} className={styles.card}>
          <h3>{card.title}</h3>
          <p>{card.detail}</p>
          <p className={styles.status}>
            {card.status === null ? disconnectedText : statusText(card.status)}
          </p>
          <Link to={routePath(card.href)} aria-label={`Open ${card.title}`}>Open</Link>
        </li>
      ))}
    </ul>
    {failed && onRetry !== undefined && (
      <div className={panelStyles.notice} role="alert">
        <p>Some of these could not be loaded.</p>
        <button type="button" onClick={onRetry}>Try again</button>
      </div>
    )}
  </>)
}

function statusText(status: CardStatus) {
  if (status.kind === 'loading') return 'Loading…'
  if (status.kind === 'failed') return 'Could not be loaded'
  return status.text
}
