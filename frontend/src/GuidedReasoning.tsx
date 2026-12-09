import { useState } from 'react'
import { gameReviewHref } from './gameRef'
import styles from './GuidedReasoning.module.css'
import { QUESTION_COUNT, REASONING_QUESTIONS } from './guidedReasoningQuestions'
import { nextOwnSessionPuzzle, requestOwnHint, revealOwnPuzzle, startOwnListSession, submitOwnMove, type OwnCompletion } from './ownPuzzleApi'
import { moveText, ownAttempt } from './OwnPuzzles'
import { PuzzlePlayer, type PlayerSource, type SessionFailure } from './PuzzlePlayer'
import shared from './PuzzleTraining.module.css'

/**
 * Guided Reasoning: the owner's hardest Own Puzzles, the ones in Hard to Solve after several wrong
 * moves or a hint, with every question to ask before a move beside the board. It is the same
 * Practice Session as Own Repetition's Hard to Solve, so results move puzzles between Training
 * Lists by the same rules. After the solution the board stays open to play the position on.
 */
export function GuidedReasoning({
  backHref,
  onSessionFailure,
}: {
  backHref: string
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const source: PlayerSource<OwnCompletion> = {
    key: 'guided-reasoning',
    back: { href: backHref, label: 'Back to Training dashboard' },
    eyebrow: 'Guided Reasoning',
    title: 'Guided Reasoning',
    description: '',
    noHeader: true,
    practice: false,
    nextLabel: 'Next puzzle',
    start: {
      kind: 'session',
      create: async () => (await startOwnListSession('hard_to_solve')).sessionId,
      next: async (sessionId) => {
        const next = await nextOwnSessionPuzzle(sessionId)
        return { ...next, attempt: ownAttempt(next.attempt) }
      },
    },
    emptyText:
      'No Own Puzzles are in Hard to Solve right now. An Own Puzzle comes here after two or more wrong ' +
      'moves or a hint, in New Own Puzzles or Own Repetition.',
    replacedText:
      'This session ended because another Own Puzzles Practice Session was started. Start a new session to continue.',
    progressLabel: 'Hard to Solve',
    wrongText: 'Not the solution. The position is unchanged; go back through the questions before your next try.',
    solvedText: 'Solved. Keep playing if you like: move either side to continue the position.',
    move: submitOwnMove,
    hint: requestOwnHint,
    reveal: revealOwnPuzzle,
    completionExtra: (completion) => (
      <>
        <p className={shared.muted}>
          The board stays open: move either side to play the position on. These moves are not checked or saved.
        </p>
        <a className={shared.externalLink} href={gameReviewHref(completion.sourceGame, completion.sourceGame.ply)}>
          Open the source game at {moveText(completion.sourceGame.ply).replace(/^M/, 'm')}
        </a>
      </>
    ),
    // A new puzzle starts with no question ticked.
    aside: (attempt) => <ReasoningQuestions key={attempt.attemptId} />,
  }
  return <PuzzlePlayer source={source} onSessionFailure={onSessionFailure} />
}

/** Every question to ask before a move, ticked as they are asked. Ticks are not saved. */
export function ReasoningQuestions() {
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set())
  const toggle = (question: string) => setAsked((current) => {
    const next = new Set(current)
    if (next.has(question)) next.delete(question)
    else next.add(question)
    return next
  })
  return (
    <section className={styles.questions} aria-labelledby="reasoning-questions-title">
      <div className={styles.questionsHeader}>
        <h4 id="reasoning-questions-title">Questions before you move</h4>
        <p className={styles.count} aria-live="polite">{asked.size} of {QUESTION_COUNT} asked</p>
      </div>
      <div className={styles.groups}>
        {REASONING_QUESTIONS.map((group) => (
          <fieldset key={group.key} className={styles.group}>
            <legend>{group.title}</legend>
            <ul>
              {group.questions.map((question) => (
                <li key={question}>
                  <label>
                    <input
                      type="checkbox"
                      checked={asked.has(question)}
                      onChange={() => toggle(question)}
                    />
                    <span>{question}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ))}
      </div>
      {asked.size > 0 && (
        <button className={shared.textButton} type="button" onClick={() => setAsked(new Set())}>
          Clear ticks
        </button>
      )}
    </section>
  )
}
