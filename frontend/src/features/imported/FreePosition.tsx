// A position without a solution: both sides' moves are free, and Stockfish says how good each one
// was when the owner asks for it (docs/specs/imported-page.md, decision 5).
import { useId, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { createHistory, stepFen, type BoardOrientation } from '../../shared/chess/boardRules'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import feedbackStyles from '../../shared/ui/MoveFeedback.module.css'
import { playPlaythroughMove, studyFailure } from '../openings/openingExplorer'
import { engineFailureText } from '../openings/studyText'
import type { SessionFailure } from './importText'
import { inTurn } from './inTurn'
import styles from './Imported.module.css'

const CHECK_MOVES = 'chess-tweek.imported.check-moves'

function readCheckMoves() {
  try {
    return localStorage.getItem(CHECK_MOVES) === 'on'
  } catch {
    return false
  }
}

function saveCheckMoves(on: boolean) {
  try {
    localStorage.setItem(CHECK_MOVES, on ? 'on' : 'off')
  } catch {
    // The choice then lasts for this position only.
  }
}

/** The board and the panel beside it; `children` are the position's own text and actions. */
export function FreePosition({ fen, orientation, label, name, heading, children, onSessionFailure }: {
  fen: string
  orientation: BoardOrientation
  label: string
  name: string
  heading: ReactNode
  children: ReactNode
  onSessionFailure: SessionFailure
}) {
  const [moves, setMoves] = useState<string[]>([])
  /** How many of the moves the board shows. A move played after stepping back replaces the later ones. */
  const [shown, setShown] = useState(0)
  const [checking, setChecking] = useState(readCheckMoves)
  const helpId = useId()
  const played = moves.slice(0, shown)
  /** The position before each played move, then the one on the board. */
  const steps = createHistory(fen, null, played)

  const move = (uci: string) => {
    setMoves([...played, uci])
    setShown(shown + 1)
    return true
  }

  return (
    <section className={styles.player} aria-label={name}>
      <div className={styles.board} data-active-board>
        <InteractiveChessBoard fen={fen} orientation={orientation} label={label} disabled={false} solution={null}
          line={moves} shownMoves={shown} onMove={move}
          navigation={{
            atStart: shown === 0,
            atEnd: shown === moves.length,
            onStep: (step) => setShown({
              start: 0, back: Math.max(0, shown - 1), forward: Math.min(moves.length, shown + 1), end: moves.length,
            }[step]),
          }} />
      </div>
      <div className={styles.side}>
        {heading}
        <label className={styles.check}>
          <input type="checkbox" checked={checking} aria-describedby={helpId} onChange={(event) => {
            setChecking(event.target.checked)
            saveCheckMoves(event.target.checked)
          }} />
          Check my moves
        </label>
        <p id={helpId} className={styles.progress}>
          Move the pieces of both sides to try your idea. When checked, Stockfish names each move&apos;s error and the better move.
        </p>
        {checking && played.length > 0 && (
          <ol className={styles.checks} aria-label="Checked moves" aria-live="polite">
            {played.map((uci, index) => (
              <CheckedMove key={played.slice(0, index + 1).join(' ')} fen={stepFen(steps[index])} uci={uci}
                onSessionFailure={onSessionFailure} />
            ))}
          </ol>
        )}
        <button type="button" className={styles.secondary} onClick={() => {
          setMoves([])
          setShown(0)
        }}>Reset position</button>
        {children}
      </div>
    </section>
  )
}

const LABELS = { none: 'Good move', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' } as const
const MATE = { none: '', missed_mate: ' It missed a forced mate.', allowed_mate: ' It allows a forced mate.' } as const

/** One move with what Stockfish says about it. A judged move is kept, so stepping through asks nothing again. */
function CheckedMove({ fen, uci, onSessionFailure }: { fen: string; uci: string; onSessionFailure: SessionFailure }) {
  const itemRef = useRef<HTMLLIElement>(null)
  const query = useQuery({
    queryKey: ['imports', 'check', fen, uci],
    // Outside theory, so Lichess is not asked. Nothing is stored.
    queryFn: ({ signal }) => inTurn(signal, () => playPlaythroughMove(fen, uci, 'quick', false, null)),
    staleTime: Infinity,
  })
  const failure = useReadFailure(query, studyFailure, onSessionFailure, ignoreFailure)
  if (query.data === undefined) {
    if (failure === null || query.isFetching) return <li ref={itemRef} tabIndex={-1}>Checking…</li>
    return (
      <li ref={itemRef} tabIndex={-1}>
        {engineFailureText(failure)}{' '}
        <button type="button" className={styles.secondary} onClick={() => {
          // The button goes while the move is checked again, so its line takes the focus.
          itemRef.current?.focus()
          void query.refetch()
        }}>Try again</button>
      </li>
    )
  }
  const { move, judgement } = query.data
  const { label, mateEvent, playedBest, bestLine } = judgement
  return (
    <li ref={itemRef} tabIndex={-1}>
      <strong>{move.san}</strong>{' '}
      <span className={feedbackStyles.label} data-label={label}>{playedBest ? 'Best move' : LABELS[label]}.</span>
      {!playedBest && <>{MATE[mateEvent]} Better: {bestLine[0].san}</>}
    </li>
  )
}
