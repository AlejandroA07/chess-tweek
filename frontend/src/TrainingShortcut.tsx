import styles from './TrainingShortcut.module.css'

export function TrainingShortcutCard({ detail, href, action, nextLesson }: {
  detail: string
  href: string
  action: string
  nextLesson?: string
}) {
  return (
    <section className={styles.shortcut} aria-labelledby="training-shortcut-title">
      <div>
        <p>Guided training</p>
        <h2 id="training-shortcut-title">Grandmaster Thinking Method</h2>
        <span>{detail}</span>
      </div>
      <div className={styles.action}>
        {nextLesson && <strong>{nextLesson}</strong>}
        <a href={href}>{action}</a>
      </div>
    </section>
  )
}
