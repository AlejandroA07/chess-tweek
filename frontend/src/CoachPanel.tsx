import { useState } from 'react'
import type { CoachCard } from './coach'
import styles from './CoachPanel.module.css'

const COACH_QUESTIONS = [
  { key: 'why', label: 'Why?' },
  { key: 'threat', label: 'What was the threat?' },
  { key: 'train', label: 'What should I train?' },
] as const

/**
 * Three fixed questions about the shown mistake, answered from the analysis. Shared by the Game
 * Review and the playthrough.
 */
export function CoachPanel({ card }: { card: CoachCard }) {
  const [question, setQuestion] = useState<(typeof COACH_QUESTIONS)[number]['key']>('why')
  return (
    <section className={styles.coach} aria-label="Coach">
      <div className={styles.coachQuestions} role="group" aria-label="Coach questions">
        {COACH_QUESTIONS.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={question === item.key}
            onClick={() => setQuestion(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className={styles.coachAnswer} aria-live="polite">
        {question === 'train' ? (
          <ul>
            {card.train.map((item) => <li key={item}>{item}</li>)}
          </ul>
        ) : (
          <p>{card[question]}</p>
        )}
      </div>
    </section>
  )
}
