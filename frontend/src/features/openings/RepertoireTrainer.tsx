import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../shared/api/queryKeys'
import { failureView } from '../../shared/api/queryView'
import { ignoreFailure, useReadFailure } from '../../shared/api/useReadFailure'
import { InteractiveChessBoard } from '../../shared/chess/ChessBoard'
import { NeedsPiece } from '../../shared/ui/NeedsPiece'
import panelStyles from '../../shared/ui/Panel.module.css'
import { routePath } from '../../shared/ui/routePath'
import { fetchEngineLine, fetchLichess, fetchLine, games, scoreText, START_FEN, studyFailure } from './openingExplorer'
import { OpeningInfo } from './OpeningInfo'
import { Playthrough } from './Playthrough'
import {
  COVERAGE_RATINGS, COVERAGE_SPEEDS, loadRepertoire, moveText, REPERTOIRES, repertoireHref, trainHref,
  type RepertoireColor, type TrainTarget,
} from './repertoireApi'
import { RepertoireLibrary } from './RepertoireLibrary'
import {
  colorName, failureText, NO_OPENING, otherFailure, positionAt, repertoireLabel, statsFailure, type Failure, type OnSessionFailure,
} from './repertoireText'
import {
  distinctLines, judgeMove, linesOf, MAX_LINE, mostCommon, NEW_ROUND, nextMoves, savedOrder, savedRound, saveOrder, saveRound,
  shownSteps, withMove, type MoveJudgement, type ReplyOrder, type TrainingLine, type TrainingRound, type TrainingStep,
} from './repertoireTraining'
import { engineFailureText } from './studyText'
import { useGameLine, useRepertoireLibrary } from './useRepertoires'
import styles from './Openings.module.css'
import own from './Repertoires.module.css'

/** How long the other side waits before it replies, so the owner sees their own move first. */
const REPLY_DELAY_MILLIS = 400

/** Every line of these repertoires, from the first move of the game. */
async function loadLines(ids: readonly number[], signal: AbortSignal): Promise<TrainingLine[]> {
  const lines = await Promise.all(ids.map(async (id) => {
    const repertoire = await loadRepertoire(id, signal)
    const start = repertoire.startUci.length === 0 ? [] : (await fetchLine(null, repertoire.startUci, signal)).moves
    return linesOf(repertoire, start)
  }))
  return distinctLines(lines.flat())
}

/**
 * Training (docs/specs/my-repertoires.md) of one repertoire, or of all those connected to an
 * opening. It plays only saved moves and changes no repertoire.
 */
export function RepertoireTrainer({ target, onSessionFailure }: { target: TrainTarget; onSessionFailure: OnSessionFailure }) {
  const library = useRepertoireLibrary(onSessionFailure)
  const cards = library.saved.query.data
  const list = library.query.data?.repertoires
  const card = target.kind === 'opening' ? cards?.find((entry) => entry.key === target.key) : undefined
  const single = target.kind === 'repertoire' ? list?.find((entry) => entry.id === target.id) : undefined
  const ids = target.kind === 'repertoire' ? [target.id]
    : list === undefined || card === undefined ? null : card.repertoires.filter((id) => list.some((entry) => entry.id === id))
  // The list opens where the trained repertoire is, until the owner opens another section.
  const home = target.kind === 'opening' ? target.key
    : cards?.find((entry) => entry.repertoires.includes(target.id))?.key ?? NO_OPENING
  const [picked, setPicked] = useState<{ key: string | null } | null>(null)
  const title = card?.name ?? (single === undefined ? 'this repertoire' : repertoireLabel(single))

  const query = useQuery({
    queryKey: [...queryKeys.openingRepertoires, 'lines', ids?.join(',') ?? ''],
    queryFn: ({ signal }) => loadLines(ids ?? [], signal),
    enabled: ids !== null,
  })
  const failure = useReadFailure(query, otherFailure, onSessionFailure, ignoreFailure)
  const view = failureView(query, failure)
  const side = <RepertoireLibrary library={library} open={picked === null ? home : picked.key} onOpen={(key) => setPicked({ key })} training={target} />

  if (cards !== undefined && target.kind === 'opening' && card === undefined) {
    return <Message role="alert" text="This opening is not on My Openings.">{side}</Message>
  }
  if (view.kind === 'failed') {
    return <Message role="alert" text={failureText(view.failure)} onRetry={view.failure === 'not_found' ? undefined : () => void query.refetch()}>{side}</Message>
  }
  if (view.kind === 'loading') return <Message role="status" text="Loading the repertoire…">{side}</Message>
  if (view.data.length === 0) {
    return <Message role="status" text={target.kind === 'opening' ? 'No repertoire of this opening holds moves yet.' : 'This repertoire holds no moves yet.'}>{side}</Message>
  }
  return <Training target={target} title={title} lines={view.data} side={side} onSessionFailure={onSessionFailure} />
}

function Message({ role, text, onRetry, children }: { role: 'alert' | 'status'; text: string; onRetry?: () => void; children: ReactNode }) {
  return <div className={own.studio}>
    <BackLink />
    <div className={own.studioBoard}>
      <p role={role}>{text}</p>
      {onRetry !== undefined && <button type="button" className={styles.primaryButton} onClick={onRetry}>Try again</button>}
    </div>
    {children}
  </div>
}

function BackLink() {
  return <div><Link className={styles.backLink} to={routePath(REPERTOIRES)}>Back to Repertoires</Link></div>
}

/** An opening can hold repertoires for both sides; each side has its own round. */
function Training({ target, title, lines, side, onSessionFailure }: {
  target: TrainTarget
  title: string
  lines: TrainingLine[]
  side: ReactNode
  onSessionFailure: OnSessionFailure
}) {
  const colors = (['white', 'black'] as const).filter((color) => lines.some((line) => line.color === color))
  const [picked, setPicked] = useState<RepertoireColor | null>(null)
  const color = picked !== null && colors.includes(picked) ? picked : colors[0]
  const sideLines = useMemo(() => lines.filter((line) => line.color === color), [lines, color])
  return <Round key={color} name={`${trainHref(target)} ${color}`} target={target} title={title} color={color} lines={sideLines}
    side={side} onSessionFailure={onSessionFailure}
    choice={colors.length < 2 ? null : <fieldset className={styles.choice}>
      <legend>You play</legend>
      {colors.map((value) => <label key={value}>
        <input type="radio" name="training-color" value={value} checked={color === value} onChange={() => setPicked(value)} />
        {colorName(value)}
      </label>)}
    </fieldset>} />
}

type Feedback = { judgement: Exclude<MoveJudgement, 'right'>; expected: TrainingStep[] }

function Round({ name, target, title, color, lines, side, choice, onSessionFailure }: {
  /** Names the round in the browser's storage. */
  name: string
  target: TrainTarget
  title: string
  color: RepertoireColor
  lines: TrainingLine[]
  side: ReactNode
  choice: ReactNode
  onSessionFailure: OnSessionFailure
}) {
  const queryClient = useQueryClient()
  const [stored, setStored] = useState<TrainingRound>(() => savedRound(name))
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [order, setOrder] = useState<ReplyOrder>(savedOrder)
  const [orderFailure, setOrderFailure] = useState<Failure | null>(null)
  const [evaluating, setEvaluating] = useState(false)
  /** The moves played on after the end of the line; null while training. */
  const [beyond, setBeyond] = useState<string[] | null>(null)
  /** The position the owner plays on from against Stockfish. */
  const [stockfish, setStockfish] = useState<string | null>(null)

  // Moves the repertoire no longer holds, after an edit, start the line again.
  const steps = useMemo(() => shownSteps(lines, stored.moves), [lines, stored.moves])
  const round = useMemo(() => steps === null ? { ...stored, moves: [] } : stored, [steps, stored])
  const next = useMemo(() => nextMoves(lines, round), [lines, round])
  const fen = steps?.at(-1)?.fen ?? START_FEN
  const ownTurn = (fen.split(' ')[1] === 'w') === (color === 'white')
  const finished = lines.filter((line) => round.done.includes(line.id)).length
  const allFinished = finished === lines.length
  const lineOver = next.length === 0
  const game = useGameLine([...round.moves, ...beyond ?? []], onSessionFailure)

  const change = (value: TrainingRound) => {
    setStored(value)
    saveRound(name, value)
    setFeedback(null)
    setBeyond(null)
  }

  useEffect(() => {
    if (ownTurn || next.length === 0) return
    const controller = new AbortController()
    let timer: number | undefined
    const reply = (step: TrainingStep) => {
      timer = window.setTimeout(() => {
        const value = withMove(lines, round, step.uci)
        setStored(value)
        saveRound(name, value)
      }, REPLY_DELAY_MILLIS)
    }
    if (order === 'random' || next.length === 1) {
      reply(next[Math.floor(Math.random() * next.length)])
    } else {
      gamesOfMoves(queryClient, fen).then((counts) => {
        if (!controller.signal.aborted) reply(mostCommon(next, counts))
      }, (error: unknown) => {
        if (controller.signal.aborted) return
        // Without the counts the replies go on at random, and the page says why.
        setOrderFailure(statsFailure(error, onSessionFailure))
        setOrder('random')
      })
    }
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [ownTurn, next, order, lines, round, name, fen, queryClient, onSessionFailure])

  if (stockfish !== null) {
    return <Playthrough startFen={stockfish} ownerSide={color} title={game.line?.opening ?? null}
      onExit={() => setStockfish(null)} onSessionFailure={onSessionFailure} />
  }

  const answer = (uci: string) => {
    const judgement = judgeMove(lines, round, uci)
    if (judgement !== 'right') {
      setFeedback({ judgement, expected: next })
      return false
    }
    change(withMove(lines, round, uci))
    return true
  }
  const played = round.moves.length + (beyond?.length ?? 0)
  const shown = beyond === null || beyond.length === 0 || game.line === null ? fen : positionAt(game.line, played)
  const toMove = shown.split(' ')[1] === 'w' ? 'White' : 'Black'

  return <div className={own.studio}>
    <div className={own.studioInfo}>
      <BackLink />
      <OpeningInfo line={game.line} moves={played}>
        <p><strong>Training {title}</strong></p>
        <p className={panelStyles.muted}>You play {colorName(color)}. {finished} of {lines.length} {lines.length === 1 ? 'line' : 'lines'} finished.</p>
        {target.kind === 'repertoire' && <p><Link className={styles.studyLink} to={routePath(repertoireHref(target.id))}>Edit this repertoire</Link></p>}
      </OpeningInfo>
    </div>
    <div className={`${styles.boardColumn} ${own.studioBoard}`} data-active-board>
      <InteractiveChessBoard
        fen={shown}
        orientation={color}
        label={`Training ${title}: ${toMove} to move`}
        disabled={beyond === null ? lineOver || !ownTurn : !game.settled || played >= MAX_LINE}
        solution={null}
        initialLastMove={beyond?.at(-1) ?? round.moves.at(-1) ?? null}
        arrow={feedback?.expected[0]?.uci ?? null}
        onMove={(uci) => beyond === null ? answer(uci) : setBeyond([...beyond, uci])}
        plain
        actions={<label className={own.toggle}>
          <input type="checkbox" checked={evaluating} onChange={(event) => setEvaluating(event.target.checked)} />
          Show the Stockfish evaluation
        </label>}
      />
      {evaluating && <Evaluation fen={shown} onSessionFailure={onSessionFailure} />}
      <p className={own.positionStatus} data-kind={feedback === null ? 'ready' : 'gap'} role="status">
        {beyond !== null ? 'The repertoire line has ended. You play both sides now.'
          : feedback !== null ? feedbackText(feedback, fen, title, target, round.moves.length)
            : lineOver && allFinished ? `Every line is finished: ${lines.length} of ${lines.length}.`
              : lineOver ? 'Line finished. You followed it to the end.'
                : ownTurn ? 'Your move.' : 'Your opponent is replying…'}
      </p>
      <div className={styles.noteActions}>
        {lineOver && <button type="button" className={styles.primaryButton} onClick={() => change(allFinished ? NEW_ROUND : { ...round, moves: [] })}>
          {allFinished ? 'Start again' : 'Next line'}
        </button>}
        {lineOver && round.moves.length > 0 && <>
          {beyond === null && <button type="button" onClick={() => setBeyond([])}>Keep playing both sides</button>}
          {beyond !== null && beyond.length > 0 && <button type="button" onClick={() => setBeyond(beyond.slice(0, -1))}>Take back the last move</button>}
          <button type="button" disabled={!game.settled} onClick={() => setStockfish(shown)}>Play against Stockfish</button>
        </>}
        {(finished > 0 || round.moves.length > 0) && !(lineOver && allFinished) &&
          <button type="button" className={styles.textButton} onClick={() => change(NEW_ROUND)}>Reset progress</button>}
      </div>
      {choice}
      <fieldset className={styles.choice}>
        <legend>Your opponent plays</legend>
        {(['common', 'random'] as const).map((value) => <label key={value}>
          <input type="radio" name="reply-order" value={value} checked={order === value} onChange={() => {
            setOrder(value)
            saveOrder(value)
            setOrderFailure(null)
          }} />
          {value === 'common' ? 'The most common reply first' : 'Random replies'}
        </label>)}
      </fieldset>
      {orderFailure === 'not_connected' && <NeedsPiece piece="lichess" feature="The most common order" />}
      {orderFailure !== null && <p className={panelStyles.muted} role="status">
        {orderFailure !== 'not_connected' && 'Lichess could not say which reply is most common. '}Replies are random for now.
      </p>}
    </div>
    {side}
  </div>
}

/** How many Lichess games played each move from a position, by UCI. */
async function gamesOfMoves(queryClient: QueryClient, fen: string): Promise<Map<string, number>> {
  const statistics = await queryClient.fetchQuery({
    queryKey: ['repertoire', 'lichess', fen],
    queryFn: ({ signal }) => fetchLichess(fen, [...COVERAGE_SPEEDS], [...COVERAGE_RATINGS], signal),
    staleTime: Infinity,
  })
  return new Map(statistics.moves.map((move) => [move.uci, games(move.results)]))
}

function feedbackText({ judgement, expected }: Feedback, fen: string, title: string, target: TrainTarget, moves: number) {
  const right = expected.map((step) => moveText(fen, step.san)).join(' or ')
  switch (judgement) {
    case 'finished': return `You have already finished every line with that move. Play ${right} next.`
    case 'other_order': return `Your repertoire plays that here after another move order. In this one, play ${right}.`
    case 'wrong': return target.kind === 'opening' && moves < 2
      ? `That is not your ${title}. The right move is ${right}.`
      : `That move is not in your repertoire. The right move is ${right}.`
  }
}

/** Stockfish's score of the position; its moves stay hidden, since they could give the answer away. */
function Evaluation({ fen, onSessionFailure }: { fen: string; onSessionFailure: OnSessionFailure }) {
  const id = useId()
  const query = useQuery({ queryKey: ['repertoire', 'evaluation', fen], queryFn: ({ signal }) => fetchEngineLine(fen, signal), staleTime: Infinity })
  const failure = useReadFailure(query, studyFailure, onSessionFailure, ignoreFailure)
  const view = failureView(query, failure)
  if (view.kind === 'failed') {
    return <div className={panelStyles.notice} role="alert">
      <p>{engineFailureText(view.failure)}</p>
      <button type="button" onClick={() => void query.refetch()}>Try again</button>
    </div>
  }
  return <p className={own.evaluation}>
    <span id={id}>Stockfish, from White's side:</span>{' '}
    <output aria-labelledby={id} className={styles.technical}>{view.kind === 'loading' ? 'thinking…' : scoreText(view.data)}</output>
  </p>
}
