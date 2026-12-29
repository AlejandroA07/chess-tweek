// "Show me why", in the review and in Test mode: the two lines play themselves on the board.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BoardSteps } from '../../shared/chess/boardSteps'
import { ChessBoard, type BoardOrientation } from '../../shared/chess/ChessBoard'
import { EvaluationBar } from '../../shared/chess/EvaluationBar'
import type { WhyStory } from './whyStory'
import styles from './WhyBest.module.css'

/** How long each position stays, and one that names the idea. */
export const FRAME_MS = 1600
export const IDEA_MS = 3600

export function WhyBest({ story, orientation, closeLabel, wordsHost = null, onClose }: {
  story: WhyStory
  orientation: BoardOrientation
  closeLabel: string
  /** Where the words and buttons go when only the board has room here, as in Test mode's layout. */
  wordsHost?: HTMLElement | null
  onClose: () => void
}) {
  const { frames, readMore } = story
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(true)
  const last = frames.length - 1
  const frame = frames[index]
  const atEnd = index === last
  const running = playing && !atEnd

  const { idea } = frame
  useEffect(() => {
    if (!running) return
    const timer = window.setTimeout(() => setIndex(index + 1), idea === null ? FRAME_MS : IDEA_MS)
    return () => window.clearTimeout(timer)
  }, [running, index, idea])

  // It takes the place of the button that opened it.
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headingRef.current?.focus(), [])

  const showing = (next: number) => {
    setPlaying(false)
    setIndex(Math.min(last, Math.max(0, next)))
  }
  const board = (
    <div className={styles.boardRow}>
      <EvaluationBar evaluation={frame.evaluation} orientation={orientation} />
      <ChessBoard
        fen={frame.fen}
        orientation={orientation}
        label={`${frame.caption} ${idea ?? ''}`.trim()}
        highlight={frame.highlight}
        arrow={frame.arrow}
        pointers={frame.pointers}
        spots={frame.spots}
      />
    </div>
  )
  const words = (
    <section className={styles.why} aria-label="Show me why">
      <h3 ref={headingRef} tabIndex={-1}>{frame.part === 'played' ? 'After the move played' : 'With the best move'}</h3>
      <p className={styles.caption} aria-live="polite">
        <span>{frame.caption}</span>
        {idea !== null && <strong>{idea}</strong>}
      </p>
      {wordsHost === null && board}
      <div className={styles.controls}>
        <button type="button" className={styles.play} onClick={() => {
          if (atEnd) setIndex(0)
          setPlaying(atEnd || !playing)
        }}>
          {atEnd ? 'Play again' : playing ? 'Pause' : 'Play'}
        </button>
        <BoardSteps
          label="Steps of the explanation"
          navigation={{
            atStart: index === 0,
            atEnd,
            onStep: (step) => showing(step === 'start' ? 0 : step === 'back' ? index - 1 : step === 'forward' ? index + 1 : last),
          }}
        />
        <button type="button" className={styles.close} onClick={onClose}>{closeLabel}</button>
      </div>
      {readMore !== null && (
        <p className={styles.more}>
          <a href={readMore.url} target="_blank" rel="noreferrer">Read about {readMore.name} on Wikipedia</a>
        </p>
      )}
    </section>
  )
  return wordsHost === null ? words : <>{board}{createPortal(words, wordsHost)}</>
}
