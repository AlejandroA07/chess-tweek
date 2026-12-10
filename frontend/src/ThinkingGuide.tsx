import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { InteractiveChessBoard, type BoardOrientation } from './ChessBoard'
import { CoachPanel } from './CoachPanel'
import { coachCardAfter } from './coach'
import { DashboardCards } from './DashboardCards'
import { EvaluationBar } from './EvaluationBar'
import {
  fetchPlaythroughReply,
  playPlaythroughMove,
  START_FEN,
  StudyRequestError,
  type MoveJudgement,
  type StudyFailure,
} from './openingExplorer'
import {
  BUSY_RETRY_MILLIS,
  depthOf,
  evaluationAt,
  LABEL_TEXT,
  playthroughFailureText,
  sideToMove,
  titleCase,
  Verdict,
} from './Playthrough'
import playStyles from './Playthrough.module.css'
import {
  addOwnerMove,
  addReply,
  childByMove,
  createTree,
  currentNode,
  goTo,
  otherMoves,
  shownLine,
  type PlaythroughNode,
  type PlaythroughTree,
} from './playthroughTree'
import { ReasoningQuestions } from './ReasoningQuestions'
import { numberedLabel } from './studyText'
import styles from './ThinkingGuide.module.css'
import {
  CASTLE_WITHIN_MOVES,
  endsOpeningReadiness,
  GUIDE_CARDS,
  guideCardHref,
  openingReadinessEnd,
  ownerMovesTo,
  THINKING_GUIDE,
  type GuideCard,
} from './guideCards'
import layout from './ThinkingPractice.module.css'
import type { ConnectionState, SessionFailure } from './thinkingPracticeParts'

type Side = 'white' | 'black'
type Request =
  | { kind: 'idle' }
  | { kind: 'pending'; what: 'move' | 'reply' }
  | { kind: 'failed'; failure: StudyFailure; retry: () => void }
  /** Stockfish is busy with a game analysis; the request is tried again until it is free. */
  | { kind: 'waiting'; what: 'move' | 'reply' }

const OPENING_NAMES: Record<Side, string> = { white: 'London System', black: 'Caro-Kann Defense' }

/** The Thinking Guide page: one card per phase of the game, in order. */
export function ThinkingGuideHome() {
  return (
    <DashboardCards
      label="Thinking Guide cards"
      disconnectedText="Connect Lichess to play"
      cards={GUIDE_CARDS.map((card) => ({
        title: card.title,
        detail: card.detail,
        href: guideCardHref(card.key),
        status: {
          kind: 'ready',
          text: card.playable
            ? `Play until you castle, within ${CASTLE_WITHIN_MOVES} moves`
            : 'Comes after Opening Readiness lines can be kept',
        },
      }))}
    />
  )
}

/**
 * One card's screen: its title and guiding text on the left, the board in the middle, and the
 * questions to ask before a move on the right.
 */
export function GuideCardScreen({ card, connectionState, onSessionFailure }: {
  card: GuideCard
  connectionState: ConnectionState
  onSessionFailure: SessionFailure
}) {
  const [side, setSide] = useState<Side | null>(null)
  const [game, setGame] = useState(0)
  const guidance = (
    <>
      <h2 className={styles.cardTitle}>{card.title}</h2>
      {card.guidance.map((part) => <section key={part.heading ?? 'guidance'} className={styles.guidancePart}
        aria-label={part.heading ?? undefined}>
        {part.heading !== null && <h3 className={styles.guidanceHeading}>{part.heading}</h3>}
        <ul className={styles.guidance}>
          {part.points.map((point) => <li key={point}>{point}</li>)}
        </ul>
      </section>)}
    </>
  )

  let play: ReactNode
  if (!card.playable) {
    play = <div className={styles.waiting}>
      <p>
        This card continues from the Opening Readiness lines you keep. Keeping a line comes next, so this card
        cannot be played yet.
      </p>
      <a href={guideCardHref('opening-readiness')}>Play Opening Readiness</a>
    </div>
  } else if (connectionState !== 'connected') {
    play = <div className={styles.waiting} aria-live="polite">
      <p>{connectionState === 'checking'
        ? 'Checking your Lichess connection…'
        : 'Stockfish judges your moves through your connected account. Connect Lichess from Dashboard to play.'}</p>
    </div>
  } else if (side === null) {
    play = <SideChoice onChoose={setSide} />
  } else {
    return <OpeningReadinessGame
      // "New game" starts a fresh tree.
      key={game}
      guidance={guidance}
      ownerSide={side}
      onNewGame={() => {
        setSide(null)
        setGame((current) => current + 1)
      }}
      onSessionFailure={onSessionFailure}
    />
  }

  return <div className={layout.page}>
    <a className={layout.backLink} href={THINKING_GUIDE}>Back to Thinking Guide</a>
    <div className={layout.playArea}>
      <div className={layout.board}>{play}</div>
      <div className={layout.sideBox} data-area="left">
        <div className={layout.sideBoxInner}>{guidance}</div>
      </div>
      <div className={layout.sideBox} data-area="right">
        <div className={layout.sideBoxInner}><ReasoningQuestions /></div>
      </div>
    </div>
  </div>
}

function SideChoice({ onChoose }: { onChoose: (side: Side) => void }) {
  return <div className={styles.waiting}>
    <h3>Choose your opening</h3>
    <p>Stockfish plays its best move against you from the starting position.</p>
    <div className={styles.choices}>
      <button type="button" className={layout.primaryButton} onClick={() => onChoose('white')}>
        White: London System
      </button>
      <button type="button" className={layout.primaryButton} onClick={() => onChoose('black')}>
        Black: Caro-Kann Defense
      </button>
    </div>
  </div>
}

/**
 * Opening Readiness against Stockfish's best moves: every owner move is judged at once, every move
 * is kept as a branch, and a line ends when the owner castles or after 10 owner moves without
 * castling. Nothing is saved yet.
 */
function OpeningReadinessGame({ guidance, ownerSide, onNewGame, onSessionFailure }: {
  guidance: ReactNode
  ownerSide: Side
  onNewGame: () => void
  onSessionFailure: SessionFailure
}) {
  const [tree, setTree] = useState<PlaythroughTree>(stockfishTree)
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

  /** Stockfish's first move, when the owner plays Black. */
  const requestReply = useCallback((parent: PlaythroughNode) => {
    const controller = begin()
    setRequest({ kind: 'pending', what: 'reply' })
    fetchPlaythroughReply(parent.fen, 'quick', false, controller.signal).then((played) => {
      setTree((current) => addReply(current, parent.id, played))
      setRequest({ kind: 'idle' })
    }, (error: unknown) => {
      if (controller.signal.aborted) return
      setRequest(afterFailure(failed(error), 'reply', () => requestReply(parent)))
    })
  }, [failed])

  const root = tree.nodes[0]
  const started = useRef(false)
  useEffect(() => {
    if (started.current || ownerSide === 'white' || root.children.length > 0) return
    started.current = true
    requestReply(root)
  }, [ownerSide, requestReply, root])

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
      const before = parent.by === 'other' && parent.parent !== null && parent.move !== null
        ? { fen: tree.nodes[parent.parent].fen, move: parent.move.uci }
        : null
      const played = await playPlaythroughMove(parent.fen, uci, 'quick', false, before, controller.signal)
      // The line ends on the owner's castling move or 10th move, so Stockfish's reply is not shown.
      const ending = endsOpeningReadiness(played.move.san, ownerMovesTo(tree, parent))
      setTree((current) => addOwnerMove(current, parent.id, ending ? { ...played, reply: null } : played))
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
  const lineEnd = openingReadinessEnd(tree, node)
  const deciding = node.by === 'owner' && node.judgement !== null && !node.judgement.playedBest
  const canMove = !pending && ending === 'none' && lineEnd === null && toMove === ownerSide
  const label = (item: PlaythroughNode) => numberedLabel(depthOf(tree, item) - 1, item.move?.san ?? '', true, 1)
  const judged = node.by === 'owner' ? node : node.by === 'other' && node.parent !== null &&
    tree.nodes[node.parent].by === 'owner' ? tree.nodes[node.parent] : null
  const evaluation = evaluationAt(tree, node)
  const better = deciding ? node.judgement?.bestLine[0] ?? null : null
  const parent = node.parent === null ? null : tree.nodes[node.parent]
  const show = (id: number) => setTree((current) => goTo(current, id))
  const others = otherMoves(tree)
  const boardLabel = [
    'Opening Readiness board',
    node.move === null ? 'start position' : `after ${label(node)}`,
    `You play ${titleCase(ownerSide)}`,
  ].join(': ')

  return <div className={layout.page}>
    <a className={layout.backLink} href={THINKING_GUIDE}>Back to Thinking Guide</a>
    <div className={layout.playArea}>
      <div className={layout.board} data-active-board>
        <div className={layout.boardRow}>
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
            navigation={{
              atStart: pending || parent === null,
              atEnd: pending || index >= line.length - 1,
              onStep: (step) => {
                if (step === 'back') {
                  if (parent !== null) show(parent.id)
                  return
                }
                show(line[step === 'start' ? 0 : step === 'forward' ? index + 1 : line.length - 1].id)
              },
            }}
            actions={<>
              <button className={layout.secondaryButton} type="button"
                onClick={() => setOrientation(orientation === 'white' ? 'black' : 'white')}>
                Flip board
              </button>
              <button className={layout.secondaryButton} type="button" onClick={() => {
                stopWaiting()
                inFlight.current?.abort()
                onNewGame()
              }}>
                New game
              </button>
            </>}
          />
        </div>
        <p className={layout.reason}>
          You play {titleCase(ownerSide)}, the {OPENING_NAMES[ownerSide]}. Step back to any position and play
          another move to try a different line.
        </p>
      </div>
      <div className={layout.sideBox} data-area="left">
        <div className={layout.sideBoxInner}>
          {guidance}
          <section className={styles.verdict} aria-labelledby="this-move-title" aria-live="polite">
            <h3 id="this-move-title">This move</h3>
            {request.kind === 'pending' && <p role="status">{request.what === 'move'
              ? 'Stockfish is judging your move…'
              : 'Stockfish is choosing its move…'}</p>}
            {request.kind === 'waiting' && <p role="status">
              Stockfish is busy with a game analysis, so it is asked again every {BUSY_RETRY_MILLIS / 1000} seconds
              until it is free.
            </p>}
            {request.kind === 'failed' && <div className={layout.error} role="alert">
              <p>{playthroughFailureText(request.failure)}</p>
              <button type="button" className={layout.secondaryButton} onClick={request.retry}>Try again</button>
            </div>}
            {judged === null
              ? request.kind === 'idle' && <p className={styles.muted}>{node.move === null
                ? `${titleCase(toMove)} to move.`
                : `Stockfish played ${label(node)}. Your move.`}</p>
              : <Verdict
                judgement={judged.judgement as MoveJudgement}
                played={label(judged)}
                better={numberedLabel(depthOf(tree, judged) - 1, (judged.judgement as MoveJudgement).bestLine[0].san, true, 1)}
                arrowShown={deciding} />}
            {node.by === 'other' && judged !== null && <p className={styles.muted}>Stockfish answered {label(node)}.</p>}
            {lineEnd?.kind === 'castled' && <p className={playStyles.feedback}>
              You castled on move {lineEnd.moveNumber}: the opening's job is done. Step back to try another line, or
              start a new game.
            </p>}
            {lineEnd?.kind === 'not_castled' && <p className={playStyles.warning}>
              {CASTLE_WITHIN_MOVES} moves without castling: your king is still in the centre. Step back and find a
              faster way to castle.
            </p>}
            {ending !== 'none' && <p className={playStyles.feedback}>
              {ending === 'checkmate' ? 'Checkmate. The game is over.' : 'Stalemate. The game is drawn.'}
            </p>}
            {judged !== null && judged.judgement !== null && judged.judgement.label !== 'none' &&
              <CoachPanel key={judged.id} card={coachCardAfter(judged.judgement.review, judged.fen, true)} />}
            {deciding && better !== null && <div className={playStyles.actions}>
              <button type="button" className={playStyles.primary} disabled={pending} onClick={() => {
                if (parent === null) return
                show(parent.id)
                void play(parent, better.uci)
              }}>Take back and play it</button>
              {node.children.length > 0 && <button type="button" onClick={() => {
                const next = node.next ?? node.children[0]
                if (next !== undefined) show(next)
              }}>Keep my move</button>}
            </div>}
          </section>
        </div>
      </div>
      <div className={layout.sideBox} data-area="right">
        <div className={layout.sideBoxInner}><ReasoningQuestions /></div>
      </div>
      <div className={layout.underBoard}>
        <h3 className={styles.recordTitle}>Moves</h3>
        {line.length === 1
          ? <p className={styles.muted}>No moves yet.</p>
          : <ol className={styles.moves}>
            {line.slice(1).map((item) => <li key={item.id}>
              <button type="button" aria-current={item.id === node.id ? 'step' : undefined} disabled={pending}
                onClick={() => show(item.id)}>{label(item)}</button>
              {item.judgement !== null && item.judgement.label !== 'none' &&
                <span className={playStyles.label} data-label={item.judgement.label}>{LABEL_TEXT[item.judgement.label]}</span>}
            </li>)}
          </ol>}
        {others.length > 0 && <>
          <h3 className={styles.recordTitle}>Other moves tried from here</h3>
          <ol className={styles.moves}>
            {others.map((item) => <li key={item.id}>
              <button type="button" disabled={pending} onClick={() => show(item.id)}>{label(item)}</button>
            </li>)}
          </ol>
        </>}
      </div>
    </div>
  </div>
}

/** A tree whose replies always come from Stockfish, never from Masters theory. */
function stockfishTree(): PlaythroughTree {
  const tree = createTree(START_FEN)
  return { ...tree, nodes: [{ ...tree.nodes[0], theory: false }] }
}
