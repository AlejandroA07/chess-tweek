import styles from '../puzzles/GuidedReasoning.module.css'
import { REASONING_QUESTIONS } from './guidedReasoningQuestions'

/**
 * Every question to ask before a move, in groups, to read through while thinking. Guided Reasoning
 * and the Thinking Guide show the same questions beside the board.
 */
export function ReasoningQuestions() {
  return (
    <section className={styles.questions} aria-labelledby="reasoning-questions-title">
      <h3 id="reasoning-questions-title">Questions before you move</h3>
      <div className={styles.groups}>
        {REASONING_QUESTIONS.map((group) => (
          <section key={group.key} className={styles.group} aria-labelledby={`questions-${group.key}`}>
            <h4 id={`questions-${group.key}`}>{group.title}</h4>
            <ul>
              {group.questions.map((question) => <li key={question}>{question}</li>)}
            </ul>
          </section>
        ))}
      </div>
    </section>
  )
}
