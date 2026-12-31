// One position of an import's package on the board, and the way to the next one.
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { storeResult } from '../../shared/api/queryClient'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { BoardLayout } from '../../shared/ui/BoardLayout'
import { sideFromFen } from '../../shared/chess/boardRules'
import { routePath } from '../../shared/ui/routePath'
import { importKey, ImportRequestError, markPositionSeen, playImportMove, showImportSolution, type ImportDetail, type ImportedPosition, type ImportProgress } from './importApi'
import { FreePosition } from './FreePosition'
import { importHref, positionHref } from './importedRoutes'
import { importFailureText, nextToDo, progressText, reportSessionFailure, type SessionFailure } from './importText'
import styles from './Imported.module.css'

export function PositionPlayer({ detail, number, onSessionFailure }: {
  detail: ImportDetail
  number: number
  onSessionFailure: SessionFailure
}) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const headingRef = useRef<HTMLHeadingElement>(null)
  /** Set once the last position is passed. */
  const [finished, setFinished] = useState(false)
  const total = detail.positions.length

  // Each position replaces the control just used, so focus goes to its heading.
  const shown = useRef(`${number}`)
  const step = finished ? 'finished' : `${number}`
  useEffect(() => {
    if (shown.current !== step) headingRef.current?.focus()
    shown.current = step
  }, [step])

  /** Shows the progress the server just stored; a solved position stays solved. */
  const recorded = (progress: ImportProgress) => storeResult<ImportDetail>(client, importKey(detail.id), (current) =>
    current === undefined ? current : {
      ...current,
      positions: current.positions.map((position) =>
        position.number === number && position.progress !== 'solved' ? { ...position, progress } : position),
    })

  const goTo = (next: number) => {
    setFinished(false)
    void navigate(routePath(positionHref(detail.id, next)), { replace: true })
  }

  const back = <Link className={styles.backLink} to={routePath(importHref(detail.id))}>Back to {detail.title}</Link>
  if (finished) {
    const left = nextToDo(detail.positions)
    return (
      <div className={styles.page}>
        {back}
        <section className={styles.side}>
          <h2 ref={headingRef} tabIndex={-1}>End of the positions</h2>
          <p role="status">{progressText(detail)}</p>
          {left !== null && (
            <button type="button" className={styles.primary} onClick={() => goTo(left.number)}>
              Go to position {left.number}, still to do
            </button>
          )}
        </section>
      </div>
    )
  }
  const position = detail.positions[number - 1]
  const side = sideFromFen(position.fen) === 'white' ? 'White' : 'Black'
  return (
    <div className={styles.page}>
      <PositionBoard
        key={number}
        importId={detail.id}
        position={position}
        side={side}
        last={number === total}
        back={back}
        heading={(
          <>
            <p className={styles.progress}>Position {number} of {total}</p>
            <h2 ref={headingRef} tabIndex={-1}>{position.name ?? `${side} to move`}</h2>
            {position.name !== null && <p>{side} to move.</p>}
          </>
        )}
        onRecorded={recorded}
        onNext={() => {
          if (number === total) setFinished(true)
          else goTo(number + 1)
        }}
        onPrevious={number === 1 ? null : () => goTo(number - 1)}
        onSessionFailure={onSessionFailure}
      />
    </div>
  )
}

function PositionBoard({ importId, position, side, last, back, heading, onRecorded, onNext, onPrevious, onSessionFailure }: {
  importId: number
  position: ImportedPosition
  side: 'White' | 'Black'
  last: boolean
  back: React.ReactNode
  heading: React.ReactNode
  onRecorded: (progress: ImportProgress) => Promise<void>
  onNext: () => void
  onPrevious: (() => void) | null
  onSessionFailure: SessionFailure
}) {
  /** The solution's moves played so far, with the replies. */
  const [line, setLine] = useState<string[]>([])
  const [outcome, setOutcome] = useState<'solved' | 'shown' | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null)
  const playable = position.solverMoves > 0
  const orientation = sideFromFen(position.fen)

  const act = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (failure) {
      if (failure instanceof ImportRequestError && failure.code === 'illegal_move') {
        setFeedback('That move is not legal in this position.')
      } else if (!reportSessionFailure(failure, onSessionFailure)) {
        setError(importFailureText(failure, fallback))
      }
    } finally {
      setBusy(false)
    }
  }

  const move = async (uci: string) => {
    let accepted = false
    await act(async () => {
      const answer = await playImportMove(importId, position.number, line.length, uci)
      if (answer.outcome === 'wrong') {
        setFeedback('Not the solution. The position is unchanged; try another move.')
        return
      }
      accepted = true
      setLine([...line, uci, ...(answer.reply === null ? [] : [answer.reply])])
      if (answer.outcome === 'solved') {
        setOutcome('solved')
        setFeedback(null)
        await onRecorded('solved')
      } else {
        setFeedback(`Correct. ${side === 'White' ? 'Black' : 'White'} replied; find the next move.`)
      }
    }, 'The move could not be checked.')
    return accepted
  }

  const show = () => act(async () => {
    setLine(await showImportSolution(importId, position.number))
    setOutcome('shown')
    setFeedback(null)
    await onRecorded('shown')
  }, 'The solution could not be shown.')

  /** A position without a solution counts as looked at once it is passed. */
  const next = () => {
    if (playable || position.progress !== null) {
      onNext()
      return
    }
    void act(async () => {
      await markPositionSeen(importId, position.number)
      await onRecorded('seen')
      onNext()
    }, 'Your place could not be saved.')
  }

  const name = `Position ${position.number}`
  const label = `${name}: ${side} to move`
  const intro = (
    <>
      {heading}
      {position.comment !== null && <p className={styles.comment}>{position.comment}</p>}
    </>
  )
  const actions = (
    <>
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" className={playable && outcome === null ? styles.secondary : styles.primary} disabled={busy} onClick={next}>
          {last ? 'Finish' : playable && outcome === null ? 'Skip' : 'Next position'}
        </button>
        {playable && outcome === null && (
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => void show()}>Show solution</button>
        )}
        {onPrevious !== null && <button type="button" className={styles.secondary} disabled={busy} onClick={onPrevious}>Previous</button>}
      </div>
    </>
  )
  if (!playable) {
    return (
      <>
        {back}
        <FreePosition fen={position.fen} orientation={orientation} label={label} name={name} heading={intro}
          onSessionFailure={onSessionFailure}>
          {actions}
        </FreePosition>
      </>
    )
  }
  return (
    <BoardLayout
      label={name}
      board={(
        <InteractiveChessBoard fen={position.fen} orientation={orientation} label={label}
          disabled={busy || outcome !== null} solution={null} line={line} controlsHost={controlsHost} latestOnly onMove={move} />
      )}
      info={(
        <div className={styles.puzzleInfo}>
          {back}
          {intro}
          {outcome === null && position.progress === 'solved' && <p>You have solved this one before.</p>}
          <p className={styles.feedback} role="status">
            {outcome === 'solved' ? 'Solved.' : outcome === 'shown' ? 'This is the solution. Step through it with the arrow buttons.' : feedback}
          </p>
        </div>
      )}
      controls={<>{actions}<div ref={setControlsHost} /></>}
    />
  )
}
