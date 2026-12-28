// What the Explorer says beside a study chapter's move, and the two ways on from it.
import { useEffect, useRef, useState } from 'react'
import type { StudyChapter } from '../openings/openingExplorer'
import styles from './ThinkingPractice.module.css'

export function ChapterComment({ chapter, shown, unsaved, disabled, busy, message, onBack, onGoOn }: {
  chapter: StudyChapter
  /** How many of its moves are on the board. */
  shown: number
  /** Going on would discard an unsaved game. */
  unsaved: boolean
  /** The board may not leave this position now. */
  disabled: boolean
  /** A move or verdict of the game is still on its way, so a new one cannot begin. */
  busy: boolean
  message: string | null
  onBack: () => void
  onGoOn: () => void
}) {
  const [asking, setAsking] = useState(false)
  const backRef = useRef<HTMLButtonElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (asking) keepRef.current?.focus()
    else backRef.current?.focus()
  }, [asking])
  const comment = shown === 0 ? chapter.intro : chapter.moves[shown - 1].comment
  return (
    <>
      {comment !== null && <p className={styles.chapterText}>{comment}</p>}
      {message !== null && <p className={styles.error} role="alert">{message}</p>}
      {asking ? (
        <div role="group" aria-label="Go on from here">
          <p>Your game is not saved. Going on from here discards it.</p>
          <button className={styles.secondaryButton} type="button" ref={keepRef} onClick={() => setAsking(false)}>Keep my game</button>
          <button className={styles.textButton} type="button" disabled={disabled || busy} onClick={onGoOn}>Discard it and go on</button>
        </div>
      ) : (
        <div>
          <button className={styles.secondaryButton} type="button" ref={backRef} disabled={disabled} onClick={onBack}>Back to your game</button>
          <button className={styles.textButton} type="button" disabled={disabled || busy} onClick={() => unsaved ? setAsking(true) : onGoOn()}>Go on from here</button>
        </div>
      )}
    </>
  )
}
