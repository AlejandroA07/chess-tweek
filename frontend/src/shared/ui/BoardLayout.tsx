import type { ReactNode, Ref } from 'react'
import { ChessBoard } from '../chess/ChessBoard'
import styles from './BoardLayout.module.css'
import { ThinkingQuestions } from './ThinkingQuestions'

/**
 * A puzzle on one screen (docs/specs/puzzle-questions.md): the board as tall as the window, what
 * the page says about the puzzle to its left, and the questions to ask before a move to its right.
 * The page's title goes over the left column. In a narrower window the columns move beside the board, then under it.
 */
export function BoardLayout({ board, info, controls, label, labelledBy }: {
  /** Null while there is no position to show: an empty board keeps its place. */
  board: ReactNode | null
  /** Scrolls when it is taller than the board. */
  info: ReactNode
  /** Always in sight at the foot of the left column. */
  controls: ReactNode
  label?: string
  labelledBy?: string
}) {
  return (
    <section className={styles.layout} aria-label={label} aria-labelledby={labelledBy} data-title-beside data-no-bar>
      <div className={styles.board} data-active-board>{board ?? <EmptyBoard />}</div>
      <div className={styles.side} data-area="info">
        <div className={styles.sideInner}>
          <div className={styles.info}>{info}</div>
          <div className={styles.controls}>{controls}</div>
        </div>
      </div>
      <div className={styles.side} data-area="questions">
        <div className={styles.sideInner}><ThinkingQuestions /></div>
      </div>
    </section>
  )
}

/**
 * The same screen for a page that chooses its puzzles beside the board (docs/specs/tactical-recognition.md):
 * the choices to the left with the button that starts them at their foot, and in `children` a
 * {@link BoardBesideChoices} with the rest. The page gives `startRef`'s element to what draws that button.
 */
export function BoardWithChoices({ label, choices, startRef, children }: {
  label: string
  choices: ReactNode
  startRef: Ref<HTMLDivElement>
  children: ReactNode
}) {
  return (
    <section className={styles.layout} aria-label={label} data-title-beside data-no-bar data-choices>
      <div className={styles.side} data-area="choices">
        <div className={styles.sideInner}>
          <div className={styles.info}>{choices}</div>
          <div ref={startRef} className={styles.start} />
        </div>
      </div>
      {children}
    </section>
  )
}

/** The board, and to its right what there is to say about the puzzle, the questions, and the buttons. */
export function BoardBesideChoices({ board, info, controls, labelledBy }: {
  board: ReactNode | null
  info: ReactNode
  controls: ReactNode
  labelledBy?: string
}) {
  return (
    <>
      <div className={styles.board} data-active-board>{board ?? <EmptyBoard />}</div>
      <section className={styles.side} data-area="puzzle" aria-labelledby={labelledBy}>
        <div className={styles.sideInner}>
          <div className={styles.puzzleInfo}>{info}</div>
          <div className={styles.questionsBelow}><ThinkingQuestions /></div>
          <div className={styles.controls}>{controls}</div>
        </div>
      </section>
    </>
  )
}

function EmptyBoard() {
  return (
    <div aria-hidden="true">
      <ChessBoard fen="8/8/8/8/8/8/8/8 w - - 0 1" orientation="white" label="No position" highlight={null} arrow={null} />
    </div>
  )
}
