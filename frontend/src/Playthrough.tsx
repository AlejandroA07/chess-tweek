import { useCallback, useEffect, useRef, useState } from 'react'
import { InteractiveChessBoard, type BoardOrientation } from './ChessBoard'
import { EvaluationBar, formatEngineScore, type BarEvaluation } from './EvaluationBar'
import { CoachPanel } from './CoachPanel'
import { coachCardAfter } from './coach'
import styles from './Openings.module.css'
import playStyles from './Playthrough.module.css'
import {
  fetchPlaythroughReply,
  playPlaythroughMove,
  savePlaythrough,
  StudyRequestError,
  type SavedLineMove,
  type MoveJudgement,
  type PlaythroughDepth,
  type StudyFailure,
} from './openingExplorer'
import {
  addOwnerMove,
  addReply,
  childByMove,
  createTree,
  currentNode,
  goTo,
  otherMoves,
  savedLine,
  shownLine,
  treeFromLine,
  type PlaythroughNode,
  type PlaythroughTree,
} from './playthroughTree'
import { engineFailureText, failureText, numberedLabel } from './studyText'

type SessionFailure = 'not_connected' | 'session_unavailable'
type Side = 'white' | 'black'
type Request =
  | { kind: 'idle' }
  | { kind: 'pending'; what: 'move' | 'reply' }
  | { kind: 'failed'; failure: StudyFailure; retry: () => void }
  /** Stockfish is busy with a game analysis; the request is tried again until it is free. */
  | { kind: 'waiting'; what: 'move' | 'reply' }

/** How long to wait before asking a busy Stockfish again. */
export const BUSY_RETRY_MILLIS = 5_000

const DEPTH_LABELS: Record<PlaythroughDepth, string> = {
  quick: 'Quick, about 1.5 seconds a move',
  deep: 'Deep, about 6 seconds a move, as the Game Review checks its findings',
}
const LABEL_TEXT = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' } as const

/**
 * The interactive playthrough with Stockfish (Stage 10 Part 5): from a study position the owner
 * plays the side at the bottom of the board, Stockfish judges each move with the Game Review
 * labels, and the other side moves by itself, from Masters theory and then Stockfish. Every move
 * is kept: a move from an earlier position starts a branch. Nothing is saved when it ends.
 */
export function Playthrough({ startFen, ownerSide, title, saved = null, onExit, onSessionFailure }: {
  startFen: string
  ownerSide: Side
  /** The opening's name, saved as the playthrough's title; null when unnamed. */
  title: string | null
  /** A playthrough saved to Games, opened again with its line. */
  saved?: { id: number; moves: SavedLineMove[] } | null
  onExit: () => void
  onSessionFailure: (failure: SessionFailure) => void
}) {
  const [tree, setTree] = useState<PlaythroughTree>(() => saved === null
    ? createTree(startFen)
    : treeFromLine(startFen, saved.moves))
  const [savedId, setSavedId] = useState<number | null>(saved?.id ?? null)
  /** The moves of the line last saved, so the panel can say when the shown line differs. */
  const [savedKey, setSavedKey] = useState<string | null>(saved === null ? null : saved.moves.map((item) => item.move.uci).join(' '))
  const [saving, setSaving] = useState<'idle' | 'saving' | { failure: StudyFailure }>('idle')
  const [depth, setDepth] = useState<PlaythroughDepth>('quick')
  const [orientation, setOrientation] = useState<BoardOrientation>(ownerSide)
  const [request, setRequest] = useState<Request>({ kind: 'idle' })
  const inFlight = useRef<AbortController | null>(null)
  const busyRetry = useRef<number | null>(null)
  const stopWaiting = () => {
    if (busyRetry.current !== null) window.clearTimeout(busyRetry.current)
    busyRetry.current = null
  }
  useEffect(() => () => {
    inFlight.current?.abort()
    if (busyRetry.current !== null) window.clearTimeout(busyRetry.current)
  }, [])

  /** Hands a lost session to the app; returns any other failure, or null for a cancelled request. */
  const failed = useCallback((error: unknown): StudyFailure | null => {
    if (error instanceof DOMException && error.name === 'AbortError') return null
    const failure: StudyFailure = error instanceof StudyRequestError ? error.failure : { kind: 'unavailable' }
    if (failure.kind === 'not_connected' || failure.kind === 'session_unavailable') {
      onSessionFailure(failure.kind)
      return null
    }
    return failure
  }, [onSessionFailure])

  /** The next state after a failed request: wait out a busy engine, otherwise offer Try again. */
  const afterFailure = (failure: StudyFailure | null, what: 'move' | 'reply', retry: () => void): Request => {
    if (failure === null) return { kind: 'idle' }
    if (failure.kind === 'engine_busy') {
      busyRetry.current = window.setTimeout(retry, BUSY_RETRY_MILLIS)
      return { kind: 'waiting', what }
    }
    return { kind: 'failed', failure, retry }
  }

  const begin = () => {
    stopWaiting()
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller
    return controller
  }

  /** Asks for the other side's move from {@code parent}, when the playthrough starts with it to move. */
  const requestReply = useCallback((parent: PlaythroughNode) => {
    const controller = begin()
    setRequest({ kind: 'pending', what: 'reply' })
    fetchPlaythroughReply(parent.fen, depth, parent.theory, controller.signal).then((played) => {
      setTree((current) => addReply(current, parent.id, played))
      setRequest({ kind: 'idle' })
    }, (error: unknown) => {
      if (controller.signal.aborted) return
      setRequest(afterFailure(failed(error), 'reply', () => requestReply(parent)))
    })
  }, [depth, failed])

  const root = tree.nodes[0]
  const startsWithOther = sideToMove(root.fen) !== ownerSide && root.children.length === 0
  const started = useRef(false)
  useEffect(() => {
    if (started.current || !startsWithOther) return
    started.current = true
    requestReply(root)
  }, [startsWithOther, requestReply, root])

  /** Plays the owner's move from {@code parent}; a move played there before is shown again. */
  const play = async (parent: PlaythroughNode, uci: string): Promise<boolean> => {
    const known = childByMove(tree, parent.id, uci)
    if (known !== null) {
      const onward = known.judgement?.playedBest === true && known.next !== null ? known.next : known.id
      setTree((current) => goTo(current, onward))
      return true
    }
    const controller = begin()
    setRequest({ kind: 'pending', what: 'move' })
    try {
      // The other side's move into this position lets the tactic rules look one move back.
      const before = parent.by === 'other' && parent.parent !== null && parent.move !== null
        ? { fen: tree.nodes[parent.parent].fen, move: parent.move.uci }
        : null
      const played = await playPlaythroughMove(parent.fen, uci, depth, parent.theory, before, controller.signal)
      setTree((current) => addOwnerMove(current, parent.id, played))
      setRequest({ kind: 'idle' })
      return true
    } catch (error: unknown) {
      if (controller.signal.aborted) return false
      setRequest(afterFailure(failed(error), 'move', () => {
        setTree((current) => goTo(current, parent.id))
        void play(parent, uci)
      }))
      return false
    }
  }

  const node = currentNode(tree)
  const line = shownLine(tree)
  const index = line.findIndex((item) => item.id === node.id)
  const pending = request.kind === 'pending' || request.kind === 'waiting'
  const toMove = sideToMove(node.fen)
  const ending = node.judgement?.ending ?? node.reply?.ending ?? 'none'
  const ended = ending !== 'none'
  // A move that was not Stockfish's choice can be taken back even when it ended the game.
  const deciding = node.by === 'owner' && node.judgement !== null && !node.judgement.playedBest
  const canMove = !pending && !ended && toMove === ownerSide
  const whiteFirst = sideToMove(root.fen) === 'white'
  const firstMove = Number(root.fen.split(' ')[5]) || 1
  const label = (item: PlaythroughNode) => numberedLabel(depthOf(tree, item) - 1, item.move?.san ?? '', whiteFirst, firstMove)
  const judged = node.by === 'owner' ? node : node.by === 'other' && node.parent !== null &&
    tree.nodes[node.parent].by === 'owner' ? tree.nodes[node.parent] : null
  const evaluation = evaluationAt(tree, node)
  const better = deciding ? node.judgement?.bestLine[0] ?? null : null
  const parent = node.parent === null ? null : tree.nodes[node.parent]
  const show = (id: number) => setTree((current) => goTo(current, id))
  const lineToSave = savedLine(tree)
  const lineKey = lineToSave.map((item) => item.move.uci).join(' ')

  const save = async () => {
    setSaving('saving')
    try {
      const id = await savePlaythrough({ title, startFen, ownerSide, moves: lineToSave }, savedId)
      setSavedId(id)
      setSavedKey(lineKey)
      setSaving('idle')
    } catch (error: unknown) {
      const failure = failed(error)
      setSaving(failure === null ? 'idle' : { failure })
    }
  }

  const boardLabel = [
    'Playthrough board',
    node.move === null ? 'start position' : `after ${label(node)}`,
    ended ? ending : `${titleCase(toMove)} to move`,
    `You play ${titleCase(ownerSide)}`,
  ].join(': ')

  return <div className={styles.workspace}>
    <div className={styles.boardColumn} data-active-board>
      <div className={playStyles.boardRow}>
        {evaluation !== null && <EvaluationBar evaluation={evaluation} orientation={orientation} />}
        <InteractiveChessBoard
          fen={node.fen}
          orientation={orientation}
          label={boardLabel}
          disabled={!canMove}
          solution={null}
          initialLastMove={node.move?.uci ?? null}
          arrow={better?.uci ?? null}
          onMove={(uci) => play(node, uci)}
        />
      </div>
      <div className={styles.boardControls} role="group" aria-label="Move through the playthrough">
        <button type="button" onClick={() => show(line[0].id)} disabled={pending || index === 0}>Start</button>
        <button type="button" onClick={() => parent !== null && show(parent.id)} disabled={pending || parent === null}>Back</button>
        <button type="button" onClick={() => show(line[index + 1].id)} disabled={pending || index >= line.length - 1}>Forward</button>
        <button type="button" onClick={() => show(line[line.length - 1].id)} disabled={pending || index >= line.length - 1}>End</button>
        <button type="button" onClick={() => setOrientation(orientation === 'white' ? 'black' : 'white')}>Flip Board</button>
      </div>
      <p className={styles.muted}>
        You play {titleCase(ownerSide)}. {orientation === 'white' ? 'White' : 'Black'} at the bottom.
        {!ended && ` ${titleCase(toMove)} to move.`}
      </p>
    </div>
    <div className={styles.sideColumn}>
      <section className={styles.panel} aria-labelledby="playthrough-title">
        <p className={styles.eyebrow}>Play it through with Stockfish</p>
        <h2 id="playthrough-title">Your playthrough</h2>
        <p className={styles.muted}>
          Make your moves on the board. Stockfish judges each one with the Game Review labels, and the other side
          answers by itself: the most played Masters move while the line is in theory, then Stockfish's best move.
          Unless you save it to Games, the playthrough is discarded when you end it.
        </p>
        <fieldset className={styles.choice} disabled={pending}>
          <legend>Stockfish's time</legend>
          {(['quick', 'deep'] as const).map((value) => <label key={value}>
            <input type="radio" name="playthrough-depth" value={value} checked={depth === value} onChange={() => setDepth(value)} />
            {DEPTH_LABELS[value]}
          </label>)}
        </fieldset>
        <div aria-live="polite">
          {request.kind === 'pending' && <p role="status">{request.what === 'move'
            ? 'Stockfish is judging your move…'
            : 'Waiting for the other side to move…'}</p>}
          {request.kind === 'waiting' && <p role="status">
            Stockfish is busy with a game analysis, so it is waiting. {request.what === 'move' ? 'Your move is' : 'The other side\'s move is'} asked
            for again every {BUSY_RETRY_MILLIS / 1000} seconds until it is free.
          </p>}
        </div>
        {request.kind === 'waiting' && <button type="button" className={playStyles.end} onClick={() => {
          stopWaiting()
          setRequest({ kind: 'idle' })
        }}>Stop waiting</button>}
        {request.kind === 'failed' && <div className={styles.notice} role="alert">
          <p>{playthroughFailureText(request.failure)}</p>
          <button type="button" onClick={request.retry}>Try again</button>
        </div>}
        <h3>This move</h3>
        <div aria-live="polite">
          {judged === null
            ? <p className={styles.muted}>{node.move === null ? 'Nothing played yet.' : `${label(node)} was the other side's move.`}</p>
            : <Verdict
              judgement={judged.judgement as MoveJudgement}
              played={label(judged)}
              better={numberedLabel(depthOf(tree, judged) - 1, (judged.judgement as MoveJudgement).bestLine[0].san, whiteFirst, firstMove)}
              arrowShown={deciding} />}
          {node.by === 'other' && node.reply !== null && <p className={styles.muted}>
            {node.reply.source === 'masters'
              ? `The other side played ${label(node)}, the most played Masters move here (${(node.reply.games ?? 0).toLocaleString('en-US')} games).`
              : `The other side played ${label(node)}, Stockfish's best move.`}
            {!node.theory && node.reply.source === 'stockfish' && parent !== null && parent.theory && ' Theory ended here.'}
          </p>}
          {node.lichessFailed && <p className={playStyles.warning}>
            Lichess could not be reached, so Stockfish moved instead of the Masters games. Lichess is asked again at your next move.
          </p>}
          {ended && <p className={playStyles.feedback}>{ending === 'checkmate' ? 'Checkmate. The game is over.' : 'Stalemate. The game is drawn.'}</p>}
        </div>
        {judged !== null && judged.judgement !== null && judged.judgement.label !== 'none' &&
          <CoachPanel key={judged.id} card={coachCardAfter(judged.judgement.review, judged.fen, true)} />}
        {deciding && better !== null && <div className={playStyles.actions}>
          <button type="button" className={playStyles.primary} onClick={() => {
            if (parent === null) return
            show(parent.id)
            void play(parent, better.uci)
          }}>Take back and play it</button>
          {node.children.length > 0 && <button type="button" onClick={() => {
            const next = node.next ?? node.children[0]
            if (next !== undefined) show(next)
          }}>Keep my move</button>}
        </div>}
        <h3>Moves</h3>
        {line.length === 1
          ? <p className={styles.muted}>No moves yet.</p>
          : <ol className={styles.moveList}>
            {line.slice(1).map((item) => <li key={item.id}>
              <button type="button" aria-current={item.id === node.id ? 'step' : undefined} disabled={pending}
                onClick={() => show(item.id)}>{label(item)}</button>
              {item.judgement !== null && item.judgement.label !== 'none' &&
                <span className={playStyles.label} data-label={item.judgement.label}>{LABEL_TEXT[item.judgement.label]}</span>}
            </li>)}
          </ol>}
        {otherMoves(tree).length > 0 && <>
          <h3>Other moves from here</h3>
          <ol className={styles.moveList}>
            {otherMoves(tree).map((item) => <li key={item.id}>
              <button type="button" disabled={pending} onClick={() => show(item.id)}>{label(item)}</button>
            </li>)}
          </ol>
        </>}
        <p className={styles.muted}>{node.theory ? 'This line is still in Masters theory.' : 'This line has left Masters theory.'}</p>
        <div className={playStyles.actions}>
          <button type="button" className={playStyles.primary} disabled={pending || saving === 'saving' || lineToSave.length === 0}
            onClick={() => void save()}>
            {savedId === null ? 'Save to Games' : 'Save changes'}
          </button>
        </div>
        <div aria-live="polite">
          {saving === 'saving' && <p role="status">Saving the line on the board…</p>}
          {saving === 'idle' && savedId !== null && savedKey === lineKey &&
            <p className={styles.muted}>This line is saved in <a href="#/games">Games</a>.</p>}
          {saving === 'idle' && savedId !== null && savedKey !== lineKey &&
            <p className={styles.muted}>The line on the board differs from the saved one. Save changes to keep it.</p>}
        </div>
        {typeof saving === 'object' && <div className={styles.notice} role="alert">
          <p>{saving.failure.kind === 'too_many_playthroughs'
            ? 'Games already keeps 500 playthroughs. Delete some in Games to save this one.'
            : saving.failure.kind === 'playthrough_not_found'
              ? 'This playthrough is no longer in Games.'
              : 'The playthrough could not be saved.'}</p>
          <button type="button" onClick={() => void save()}>Try again</button>
        </div>}
        <button type="button" className={playStyles.end} onClick={() => {
          stopWaiting()
          inFlight.current?.abort()
          onExit()
        }}>End playthrough</button>
      </section>
    </div>
  </div>
}

function Verdict({ judgement, played, better, arrowShown }: {
  judgement: MoveJudgement
  played: string
  better: string
  arrowShown: boolean
}) {
  const after = judgement.scoreAfter === null ? null : formatEngineScore(judgement.scoreAfter.centipawns, judgement.scoreAfter.mate)
  const loss = judgement.lossPercentagePoints.toLocaleString('en-US', { maximumFractionDigits: 1 })
  if (judgement.playedBest) {
    return <p className={playStyles.feedback}>
      {played} was Stockfish's choice.{after !== null && <> Stockfish scores the position <span className={styles.technical}>{after}</span>.</>}
    </p>
  }
  const reason = judgement.mateEvent === 'missed_mate'
    ? 'It missed a forced mate.'
    : judgement.mateEvent === 'allowed_mate'
      ? 'It allows a forced mate.'
      : `It lost ${loss} percentage points of expected score.`
  return <p className={playStyles.feedback} data-label={judgement.label}>
    {judgement.label === 'none'
      ? <>{played} is fine: it lost {loss} percentage points of expected score.</>
      : <><strong className={playStyles.label} data-label={judgement.label}>{LABEL_TEXT[judgement.label]}.</strong> {played}: {reason}</>}
    {' '}Stockfish preferred <span className={styles.technical}>{better}</span>{arrowShown ? ', shown with an arrow' : ''}.
    {after !== null && <> Stockfish now scores the position <span className={styles.technical}>{after}</span>.</>}
  </p>
}

/**
 * The evaluation of a position: Stockfish's search of it when the owner moved from it, the
 * reply's own evaluation after the other side's move, otherwise the search after the owner's move
 * that led to it. Null before any position was searched.
 */
function evaluationAt(tree: PlaythroughTree, node: PlaythroughNode): BarEvaluation | null {
  const judgedChild = node.children.map((id) => tree.nodes[id]).find((child) => child.judgement !== null)
  if (judgedChild?.judgement != null) {
    const judgement = judgedChild.judgement
    return { whiteExpected: judgement.whiteExpectedBefore, whiteCp: judgement.scoreBefore.centipawns, whiteMate: judgement.scoreBefore.mate }
  }
  const reply = node.reply?.evaluation
  if (reply != null) return { whiteExpected: reply.whiteExpected, whiteCp: reply.centipawns, whiteMate: reply.mate }
  const owner = node.judgement !== null ? node : node.parent === null ? null : tree.nodes[node.parent]
  if (owner?.judgement == null) return null
  const judgement = owner.judgement
  return {
    whiteExpected: judgement.whiteExpectedAfter,
    whiteCp: judgement.scoreAfter?.centipawns ?? null,
    whiteMate: judgement.scoreAfter?.mate ?? null,
  }
}

/** How many moves lead from the start to {@code node}. */
function depthOf(tree: PlaythroughTree, node: PlaythroughNode) {
  let count = 0
  for (let item = node; item.parent !== null; item = tree.nodes[item.parent]) count++
  return count
}

function sideToMove(fen: string): Side {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white'
}

function titleCase(side: Side) {
  return side === 'white' ? 'White' : 'Black'
}

function playthroughFailureText(failure: StudyFailure) {
  switch (failure.kind) {
    case 'engine_profile_missing':
    case 'engine_profile_outdated':
    case 'engine_busy':
    case 'engine_unavailable':
      return engineFailureText(failure)
    case 'rate_limited':
    case 'lichess_unavailable':
      return failureText(failure, 'The move could not be played.')
    default:
      return 'Stockfish could not judge this move. Try again.'
  }
}
