import { useId, type ReactNode } from 'react'
import styles from './ThinkingQuestions.module.css'
import { QUESTION_GROUPS } from './questionGroups'
import { useStoredSwitch } from './useStoredSwitch'

/**
 * The questions to ask before a move, to read beside a board while thinking
 * (docs/specs/puzzle-questions.md). The box and each group in it fold; the computer remembers what
 * was folded, for every board.
 */
export function ThinkingQuestions() {
  return (
    <Fold as="h3" title="Questions before you move" name="questions" className={styles.questions}>
      <div className={styles.groups}>
        {QUESTION_GROUPS.map((group) => (
          <Fold key={group.key} as="h4" title={group.title} name={`questions.${group.key}`} className={styles.group}>
            <ul>
              {group.questions.map((question) => <li key={question}>{question}</li>)}
            </ul>
          </Fold>
        ))}
      </div>
    </Fold>
  )
}

function Fold({ as: Heading, title, name, className, children }: {
  as: 'h3' | 'h4'
  title: string
  /** The part of the storage key that tells this fold from the others. */
  name: string
  className: string
  children: ReactNode
}) {
  const [open, setOpen] = useStoredSwitch(`chess-tweek.${name}`, true)
  const id = useId()
  return (
    <section className={className} aria-labelledby={`${id}-title`} data-open={open}>
      <Heading id={`${id}-title`}>
        <button type="button" className={styles.toggle} aria-expanded={open} onClick={() => setOpen(!open)}>{title}</button>
      </Heading>
      {open && children}
    </section>
  )
}
