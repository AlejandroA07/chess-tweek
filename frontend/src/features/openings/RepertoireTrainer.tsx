import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { routePath } from '../../shared/ui/routePath'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import styles from './Openings.module.css'
import panelStyles from '../../shared/ui/Panel.module.css'
import own from './Repertoires.module.css'
import { REPERTOIRES, repertoireHref } from './repertoireApi'
import {
  acceptBetterMove,
  answerMove,
  loadDrill,
  loadSummary,
  proceed,
  startTraining,
  stopTraining,
  trainerHref,
  TrainerRequestError,
  type Drill,
  type TrainerFailure,
  type TrainerFeedback,
  type TrainerProblem,
  type TrainerScore,
  type TrainerSummary,
} from './repertoireTrainerApi'

type SessionFailure = 'not_connected' | 'session_unavailable'
type OnSessionFailure = (failure: SessionFailure) => void

/** Hands a lost session to the app and returns null; returns any other failure, or null when cancelled. */
function otherFailure(error: unknown, onSessionFailure: OnSessionFailure): TrainerFailure | null {
  if (error instanceof DOMException && error.name === 'AbortError') return null
  const code: TrainerFailure = error instanceof TrainerRequestError ? error.code : 'unavailable'
  if (code === 'not_connected' || code === 'session_unavailable') {
    onSessionFailure(code)
    return null
  }
  return code
}

export function failureText(code: TrainerFailure): string {
  switch (code) {
    case 'not_found': return 'This training session no longer exists.'
    case 'repertoire_not_found': return 'This repertoire no longer exists.'
    case 'finished': return 'This session has ended.'
    case 'stale': return 'The session moved on. The board now shows where it is.'
    case 'illegal_move': return 'That move is not legal here.'
    case 'no_better_move': return 'Stockfish has no other move to offer here any more.'
    case 'invalid': return 'Chess Tweek could not accept this.'
    default: return 'Chess Tweek could not reach its local service. Nothing has changed; try again.'
  }
}

export function problemText(problem: TrainerProblem, retryAfterSeconds: number | null): string {
  switch (problem) {
    case 'engine_no_profile': return 'Run the Stockfish benchmark in Settings first, so Stockfish knows how long to think.'
    case 'engine_profile_outdated': return 'Stockfish was updated since its benchmark. Run the benchmark again in Settings.'
    case 'engine_busy': return 'Stockfish is busy with a game analysis. Try again when it finishes.'
    case 'engine_unavailable': return 'Stockfish could not be started. Check it in Settings.'
    case 'engine_failed': return 'Stockfish could not find a move for this position. Try again.'
    case 'lichess_rate_limited': return `Lichess asked Chess Tweek to slow down. Try again in ${retryAfterSeconds ?? 60} seconds.`
    case 'lichess_unavailable': return 'The Lichess explorer could not be reached. Try again.'
  }
}

/** A score in pawns from your side, such as "+0.3", or "mate in 2" / "mated in 2". */
export function scoreText(score: TrainerScore | null): string | null {
  if (score === null) return null
  if (score.mate !== null) return score.mate > 0 ? `mate in ${score.mate}` : `mated in ${-score.mate}`
  const pawns = (score.centipawns ?? 0) / 100
  return `${pawns > 0 ? '+' : pawns < 0 ? '−' : ''}${Math.abs(pawns).toFixed(1)}`
}

/** "Train this repertoire": starts a session and opens it. */
export function TrainButton({ repertoireId, onSessionFailure }: { repertoireId: number; onSessionFailure: OnSessionFailure }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  return <div className={styles.noteActions}>
    <button type="button" className={styles.primaryButton} disabled={busy} onClick={() => {
      setBusy(true)
      setMessage(null)
      startTraining(repertoireId).then((drill) => {
        window.location.hash = trainerHref(drill.sessionId)
      }, (error: unknown) => {
        const code = otherFailure(error, onSessionFailure)
        if (code !== null) setMessage(failureText(code))
      }).finally(() => setBusy(false))
    }}>{busy ? 'Starting…' : 'Train this repertoire'}</button>
    {busy && <p className={panelStyles.muted} role="status">Finding your first move. A new position can take Stockfish a few seconds.</p>}
    {message !== null && <p role="alert">{message}</p>}
  </div>
}

/** One training session: the board, what the last answer showed, and the summary at the end. */
export function RepertoireTrainer({ sessionId, onSessionFailure }: { sessionId: number; onSessionFailure: OnSessionFailure }) {
  const [drill, setDrill] = useState<Drill | null>(null)
  const [loadFailure, setLoadFailure] = useState<TrainerFailure | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const run = useCallback(async (action: () => Promise<Drill>) => {
    setBusy(true)
    setMessage(null)
    try {
      const next = await action()
      setDrill(next)
      return next
    } catch (error: unknown) {
      const code = otherFailure(error, onSessionFailure)
      if (code !== null) setMessage(failureText(code))
      if (code === 'stale') {
        loadDrill(sessionId).then(setDrill, () => undefined)
      }
      return null
    } finally {
      setBusy(false)
    }
  }, [onSessionFailure, sessionId])

  useEffect(() => {
    const controller = new AbortController()
    loadDrill(sessionId, controller.signal).then((value) => {
      setDrill(value)
      // A session left waiting (a reload, or an earlier problem) is taken on at once.
      if (value.stage === 'pending') void run(() => proceed(sessionId))
    }, (error: unknown) => {
      const code = otherFailure(error, onSessionFailure)
      if (code !== null) setLoadFailure(code)
    })
    return () => controller.abort()
  }, [sessionId, onSessionFailure, run])

  if (loadFailure !== null) {
    return <div className={styles.explorer}>
      <Link className={styles.backLink} to={routePath(REPERTOIRES)}>Back to Repertoires</Link>
      <p role="alert">{failureText(loadFailure)}</p>
    </div>
  }
  if (drill === null) return <p role="status">Loading the training session…</p>

  const asking = drill.stage === 'your_move' || drill.stage === 'replay'
  const feedback = drill.feedback
  const toMove = drill.fen.split(' ')[1] === 'w' ? 'White' : 'Black'

  return <div className={styles.explorer}>
    <Link className={styles.backLink} to={routePath(repertoireHref(drill.repertoireId))}>Back to {drill.repertoireName}</Link>
    <div className={styles.workspace}>
      <div className={styles.boardColumn} data-active-board>
        <InteractiveChessBoard
          fen={drill.fen}
          orientation={drill.color}
          label={`Training ${drill.repertoireName}: ${toMove} to move`}
          disabled={!asking || busy}
          solution={null}
          initialLastMove={drill.line.at(-1) ?? null}
          arrow={drill.stage === 'replay' && feedback !== null ? feedback.expected.uci : null}
          onMove={async (uci) => {
            const next = await run(() => answerMove(sessionId, uci))
            // A wrong move goes back, so the right one can be played from the same position.
            return next !== null && !(next.stage === 'replay' && next.fen === drill.fen && next.feedback?.right === false)
          }}
        />
        <p className={own.positionStatus} data-kind={drill.stage === 'replay' ? 'gap' : 'ready'} role="status">
          {stageText(drill, busy)}
        </p>
        {message !== null && <p role="alert">{message}</p>}
      </div>
      <div className={styles.sideColumn}>
        <section className={panelStyles.panel} aria-labelledby="trainer-title">
          <h2 id="trainer-title">Training {drill.repertoireName}</h2>
          <p className={panelStyles.muted}>
            You play {drill.color === 'white' ? 'White' : 'Black'} · {drill.answered} of {drill.limit} moves answered
          </p>
          {drill.newLine && drill.answered > 0 && asking && <p className={panelStyles.muted}>The last line ended; this is a new one.</p>}
          {drill.stage === 'pending' && drill.problem !== null && <div className={panelStyles.notice} role="alert">
            <p>{problemText(drill.problem, drill.retryAfterSeconds)}</p>
            <button type="button" disabled={busy} onClick={() => void run(() => proceed(sessionId))}>Try again</button>
          </div>}
          {feedback !== null && <FeedbackPanel feedback={feedback} busy={busy}
            onAccept={(uci) => void run(() => acceptBetterMove(sessionId, uci))} />}
          {feedback === null && asking && drill.note !== null && <div>
            <h3>Note</h3>
            <p className={styles.noteText}>{drill.note}</p>
          </div>}
          {drill.stage !== 'finished' && <div className={styles.noteActions}>
            <button type="button" className={styles.textButton} disabled={busy} onClick={() => void run(() => stopTraining(sessionId))}>
              End the session
            </button>
          </div>}
        </section>
        {drill.stage === 'finished' && <SummaryPanel sessionId={sessionId} repertoireId={drill.repertoireId} onSessionFailure={onSessionFailure} />}
      </div>
    </div>
  </div>
}

function stageText(drill: Drill, busy: boolean) {
  if (busy) return 'Checking… A new position can take Stockfish a few seconds.'
  switch (drill.stage) {
    case 'your_move': return 'Your move: play the move your repertoire plays here.'
    case 'replay': return drill.feedback === null ? 'Play the right move to go on.' : `Play ${drill.feedback.expected.san} to go on.`
    case 'pending': return drill.problem === null ? 'Getting the next position…' : 'Waiting. See the message beside the board.'
    case 'finished': return 'The session has ended.'
  }
}

function FeedbackPanel({ feedback, busy, onAccept }: {
  feedback: TrainerFeedback
  busy: boolean
  onAccept: (uci: string) => void
}) {
  if (feedback.right) {
    return <div>
      <p className={own.positionStatus} data-kind="ready">
        Right: {feedback.expected.san}.{feedback.reply !== null && <> Your opponent answered {feedback.reply.san}.</>}
      </p>
    </div>
  }
  const played = scoreText(feedback.playedScore)
  const expected = scoreText(feedback.expectedScore)
  return <div>
    <p className={own.positionStatus} data-kind="gap">
      Not this time. You played <span className={styles.technical}>{feedback.played.san}</span>
      {played !== null && <> ({played})</>}; your repertoire plays <span className={styles.technical}>{feedback.expected.san}</span>
      {expected !== null && <> ({expected})</>}.
    </p>
    {played === null && <p className={panelStyles.muted}>Stockfish could not score the moves this time.</p>}
    <p className={panelStyles.muted}>Scores are in pawns from your side. This position comes back later in the session and tomorrow.</p>
    {feedback.note !== null && <div>
      <h3>Note</h3>
      <p className={styles.noteText}>{feedback.note}</p>
    </div>}
    {feedback.betterMove !== null && <div className={panelStyles.notice}>
      <p>
        Stockfish now prefers <span className={styles.technical}>{feedback.betterMove.san}</span>
        {feedback.betterScore !== null && <> ({scoreText(feedback.betterScore)})</>}. Replace the saved move with it? Your
        progress on this position starts again.
      </p>
      <button type="button" disabled={busy} onClick={() => onAccept(feedback.betterMove!.uci)}>
        Play {feedback.betterMove.san} from now on
      </button>
    </div>}
  </div>
}

function SummaryPanel({ sessionId, repertoireId, onSessionFailure }: {
  sessionId: number
  repertoireId: number
  onSessionFailure: OnSessionFailure
}) {
  const [summary, setSummary] = useState<TrainerSummary | null>(null)
  const [failed, setFailed] = useState(false)
  // Raised by Try again: the summary is read once more.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    loadSummary(sessionId, controller.signal).then(setSummary, (error: unknown) => {
      if (otherFailure(error, onSessionFailure) !== null) setFailed(true)
    })
    return () => controller.abort()
  }, [sessionId, onSessionFailure, attempt])
  const retry = () => {
    setFailed(false)
    setAttempt((count) => count + 1)
  }

  return <section className={panelStyles.panel} aria-labelledby="summary-title">
    <h2 id="summary-title">Session summary</h2>
    {failed && <div className={panelStyles.notice} role="alert">
      <p>The summary could not be loaded.</p>
      <button type="button" onClick={retry}>Try again</button>
    </div>}
    {summary === null && !failed && <p role="status">Loading the summary…</p>}
    {summary !== null && <>
      <p className={own.coverageLine}>
        <strong className={styles.technical}>{summary.answered === 0 ? '–' : `${Math.round(100 * summary.rightFirst / summary.answered)}%`}</strong>{' '}
        right first time · {summary.rightFirst} of {summary.answered}
      </p>
      <ul className={own.summaryList}>
        <li>{summary.learned} of {summary.known} positions learned (right five times, on different days)</li>
        <li>{summary.newPositions === 1 ? '1 new position' : `${summary.newPositions} new positions`} met this session</li>
      </ul>
      {summary.weakest.length > 0 && <>
        <h3>Weakest positions</h3>
        <ol className={own.summaryList} aria-label="Weakest positions">
          {summary.weakest.map((weak, index) => <li key={index}>
            <Link to={routePath(repertoireHref(repertoireId, weak.line))}>Position {index + 1}</Link>{' '}
            <span className={panelStyles.muted}>{weak.wrong} wrong, {weak.right} right</span>
          </li>)}
        </ol>
      </>}
      <p className={panelStyles.muted}>
        For how much of the opening your repertoire covers, open the repertoire and press Check coverage.
      </p>
      <div className={styles.noteActions}>
        <Link className={styles.studyLink} to={routePath(repertoireHref(repertoireId))}>Open the repertoire</Link>
      </div>
      <TrainButton repertoireId={repertoireId} onSessionFailure={onSessionFailure} />
    </>}
  </section>
}
