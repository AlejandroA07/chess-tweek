import { useEffect, useId, useRef, useState } from 'react'
import styles from './MoveQuestions.module.css'
import type { GameRef } from './gameRef'
import { CAUSES, commonCauses, MAX_ANSWER, saveMoveNote, type MoveCause, type MoveNote } from './moveNotes'
import { ReviewRequestError } from './reviewData'

type Question = 'whyPlayed' | 'whyBad' | 'whyBetter' | 'takeaway'

/**
 * The review questions at one of the owner's labelled moves, with one-tap causes
 * (docs/specs/game-test-mode.md, decisions 7 and 10). A cause saves when tapped and an answer when
 * its field is left, so nothing waits for a separate Save.
 */
export function MoveQuestions({
  game,
  note,
  move,
  best,
  onSaving,
  onSessionFailure,
}: {
  game: GameRef
  /** The stored note, or an empty one. */
  note: MoveNote
  /** The played move and the engine's, for example "12. Nf3". */
  move: string
  best: string
  /** Called as a save starts, so coming back to the move never shows, or saves over, an older answer. */
  onSaving: (note: MoveNote) => void
  onSessionFailure: (failure: 'not_connected') => void
}) {
  const [draft, setDraft] = useState(note)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  // Saves go out one after another, so an older answer never overwrites a newer one.
  const queue = useRef(Promise.resolve())
  // The note last sent; null after a failure, so the same answers can be sent again.
  const sent = useRef<MoveNote | null>(note)
  const latest = useRef(note)
  const titleId = useId()

  const save = (next: MoveNote) => {
    if (JSON.stringify(next) === JSON.stringify(sent.current)) return
    sent.current = next
    setStatus('saving')
    onSaving(next)
    queue.current = queue.current.then(async () => {
      try {
        await saveMoveNote(game, next)
        setStatus('saved')
      } catch (error) {
        if (error instanceof ReviewRequestError && error.failure === 'not_connected') onSessionFailure('not_connected')
        sent.current = null
        setStatus('failed')
      }
    })
  }

  // Stepping to another move with an answer still being written saves it.
  const saveLatest = useRef(save)
  useEffect(() => {
    saveLatest.current = save
    latest.current = draft
  })
  useEffect(() => () => saveLatest.current(latest.current), [])

  const toggle = (cause: MoveCause) => {
    const next = {
      ...draft,
      causes: draft.causes.includes(cause) ? draft.causes.filter((item) => item !== cause) : [...draft.causes, cause],
    }
    setDraft(next)
    save(next)
  }
  const answer = (question: Question, label: string) => (
    <label>
      <span>{label}</span>
      <textarea
        rows={2}
        maxLength={MAX_ANSWER}
        value={draft[question]}
        onChange={(event) => setDraft({ ...draft, [question]: event.target.value })}
        onBlur={() => save(draft)}
      />
    </label>
  )

  return (
    <section className={styles.questions} aria-labelledby={titleId}>
      <h3 id={titleId}>Questions about {move}</h3>
      {answer('whyPlayed', 'Why did I make this move?')}
      <div className={styles.causes} role="group" aria-label="What caused the mistake">
        {CAUSES.map((cause) => (
          <button
            key={cause.value}
            type="button"
            aria-pressed={draft.causes.includes(cause.value)}
            onClick={() => toggle(cause.value)}
          >
            {cause.text}
          </button>
        ))}
      </div>
      {answer('whyBad', 'Why is it not good?')}
      {answer('whyBetter', `Why is ${best} better?`)}
      {answer('takeaway', 'Is there a takeaway?')}
      <p className={styles.status} role="status" data-failed={status === 'failed' || undefined}>
        {status === 'saving' && 'Saving…'}
        {status === 'saved' && 'Saved.'}
        {status === 'idle' && 'Answers save when you leave a field.'}
        {status === 'failed' && 'Not saved. '}
        {status === 'failed' && <button type="button" onClick={() => save(draft)}>Try again</button>}
      </p>
    </section>
  )
}

/** The causes tapped in this game, most common first; nothing before the first one. */
export function CauseSummary({ notes }: { notes: readonly MoveNote[] }) {
  const causes = commonCauses(notes)
  if (causes.length === 0) return null
  return (
    <section className={styles.summary} aria-label="Most common causes">
      <h2>Most common causes</h2>
      <ol>
        {causes.map((cause) => (
          <li key={cause.value}>
            {cause.text} <span>{cause.count} {cause.count === 1 ? 'move' : 'moves'}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
