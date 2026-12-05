import styles from './DashboardCards.module.css'

/** One card's status line: still loading, a sentence, or a failure to load. */
export type CardStatus = { kind: 'loading' } | { kind: 'ready'; text: string } | { kind: 'failed' }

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
}: {
  label: string
  cards: DashboardCard[]
  /** The status line while the Lichess connection is missing. */
  disconnectedText: string
}) {
  return (
    // Rows stay full: three across when the cards come in threes (six), otherwise two.
    <ul className={styles.grid} aria-label={label} data-columns={cards.length % 3 === 0 ? 3 : 2}>
      {cards.map((card) => (
        <li key={card.href} className={styles.card}>
          <h3>{card.title}</h3>
          <p>{card.detail}</p>
          <p className={styles.status} aria-live="polite">
            {card.status === null ? disconnectedText : statusText(card.status)}
          </p>
          <a href={card.href} aria-label={`Open ${card.title}`}>Open</a>
        </li>
      ))}
    </ul>
  )
}

function statusText(status: CardStatus) {
  if (status.kind === 'loading') return 'Loading…'
  if (status.kind === 'failed') return 'Could not be loaded'
  return status.text
}
