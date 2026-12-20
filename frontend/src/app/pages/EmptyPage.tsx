// The intentional empty state of a destination without content yet, such as Reports, or one that
// needs a connection. Moved from App.tsx.
import styles from '../App.module.css'
import { NavIcon } from '../NavIcon'
import { destination } from '../navigation'

export function EmptyPage({ section }: { section: string }) {
  const { icon, emptyState } = destination(section)
  return (
    <section className={styles.emptyState} aria-labelledby="workspace-title">
      <span className={styles.emptyStateIcon}>
        <NavIcon name={icon} />
      </span>
      <p className={styles.eyebrow}>{emptyState.eyebrow}</p>
      <h2 id="workspace-title">{emptyState.title}</h2>
      <p>{emptyState.description}</p>
    </section>
  )
}
