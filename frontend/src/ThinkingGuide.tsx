import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { InteractiveChessBoard, type BoardOrientation } from './ChessBoard'
import { CoachPanel } from './CoachPanel'
import { coachCardAfter } from './coach'
import { connectedStatus, DashboardCards, type CardStatus } from './DashboardCards'
import { EvaluationBar } from './EvaluationBar'
import {
  CASTLE_WITHIN_MOVES,
  CARD_MOVES,
  cardLineEnd,
  endsCardLine,
  GUIDE_CARDS,
  guideCardHref,
  nextCard,
  ownerMovesTo,
  positionsTo,
  previousCard,
  THINKING_GUIDE,
  type DrawRule,
  type GuideCard,
} from './guideCards'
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
  keepGuideLine,
  loadGuideCounts,
  loadGuideLines,
  removeGuideLine,
  type GuideCounts,
  type GuideFailure,
  type KeepingCard,
  type KeptLine,
} from './thinkingGuideApi'
import layout from './ThinkingPractice.module.css'
import { reportSessionFailure, type ConnectionState, type SessionFailure } from './thinkingPracticeParts'
import { TrainingRequestError } from './trainingRequestError'

type Side = 'white' | 'black'
type Request =
  | { kind: 'idle' }
  | { kind: 'pending'; what: 'move' | 'reply' }
  | { kind: 'failed'; failure: StudyFailure; retry: () => void }
  /** Stockfish is busy with a game analysis; the request is tried again until it is free. */
  | { kind: 'waiting'; what: 'move' | 'reply' }
/** Where a card's game starts: the starting position, or the end of a line kept from the card before. */
type GameStart = { fen: string; side: Side; from: KeptLine | null }
type Keeping = { node: number; state: 'keeping' | 'kept' | GuideFailure }

const OPENING_NAMES: Record<Side, string> = { white: 'London System', black: 'Caro-Kann Defense' }
const DRAW_TEXT: Record<DrawRule, string> = {
  repetition: 'Draw by repetition: the same position came up a third time. The game is over.',
  fifty_moves: 'Draw by the 50-move rule: 50 moves each without a capture or a pawn move. The game is over.',
  insufficient_material: 'Draw: neither side has enough pieces left to checkmate. The game is over.',
}

/** The Thinking Guide page: one card per phase of the game, in order, with what is kept from each. */
export function ThinkingGuideHome({ connectionState, onSessionFailure }: {
  connectionState: ConnectionState
  onSessionFailure: SessionFailure
}) {
  const [counts, setCounts] = useState<GuideCounts | 'loading' | 'failed'>('loading')
  useEffect(() => {
    if (connectionState !== 'connected') return
    const controller = new AbortController()
    setCounts('loading')
    loadGuideCounts(controller.signal).then(setCounts, (error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return
      reportSessionFailure(error, onSessionFailure)
      setCounts('failed')
    })
    return () => controller.abort()
  }, [connectionState, onSessionFailure])

  return (
    <DashboardCards
      label="Thinking Guide cards"
      disconnectedText="Connect Lichess to play"
      cards={GUIDE_CARDS.map((card) => ({
        title: card.title,
        detail: card.detail,
        href: guideCardHref(card.key),
        status: connectedStatus(connectionState, cardStatus(card, counts)),
      }))}
    />
  )
}

/** A card's status line: how many lines it has to continue and how many were kept from it. */
export function cardStatus(card: GuideCard, counts: GuideCounts | 'loading' | 'failed'): CardStatus {
  if (counts === 'loading') return { kind: 'loading' }
  if (counts === 'failed') return { kind: 'failed' }
  const kept = keptCount(counts, card)
  const previous = previousCard(card.key)
  if (previous === null) {
    return { kind: 'ready', text: kept === 0 ? `Play until you castle, within ${CASTLE_WITHIN_MOVES} moves` : linesText(kept, 'kept') }
  }
  const available = keptCount(counts, previous)
  if (available === 0) return { kind: 'ready', text: `Keep a line from ${previous.title} to start` }
  // The last card is played out and keeps nothing.
  if (nextCard(card.key) === null) return { kind: 'ready', text: linesText(available, 'to continue') }
  return { kind: 'ready', text: `${linesText(available, 'to continue')} · ${kept} kept` }
}

function keptCount(counts: GuideCounts, card: GuideCard) {
  return card.key === 'conversion-and-endgame' ? 0 : counts[card.key]
}

export function linesText(count: number, what: string) {
  return `${count} ${count === 1 ? 'line' : 'lines'} ${what}`
}

/**
 * One card's screen: its title and guiding text on the left, the board in the middle, and the
 * questions to ask before a move on the right. Opening Readiness starts with the choice of side;
 * every later card starts from a line kept in the card before.
 */
export function GuideCardScreen({ card, connectionState, onSessionFailure }: {
  card: GuideCard
  connectionState: ConnectionState
  onSessionFailure: SessionFailure
}) {
  const [start, setStart] = useState<GameStart | null>(null)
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
  const previous = previousCard(card.key)

  let play: ReactNode
  if (connectionState !== 'connected') {
    play = <div className={styles.waiting} aria-live="polite">
      <p>{connectionState === 'checking'
        ? 'Checking your Lichess connection…'
        : 'Stockfish judges your moves through your connected account. Connect Lichess from Dashboard to play.'}</p>
    </div>
  } else if (start === null) {
    play = previous === null
      ? <SideChoice onChoose={(side) => setStart({ fen: START_FEN, side, from: null })} />
      : <LineChoice previous={previous} onChoose={(line) => setStart({ fen: line.fen, side: line.side, from: line })}
        onSessionFailure={onSessionFailure} />
  } else {
    return <CardGame
      // "New game" starts a fresh tree.
      key={game}
      card={card}
      guidance={guidance}
      start={start}
      onNewGame={() => {
        setStart(null)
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

/** The lines kept from the card before, to continue one; each can be removed after a confirmation. */
function LineChoice({ previous, onChoose, onSessionFailure }: {
  previous: GuideCard
  onChoose: (line: KeptLine) => void
  onSessionFailure: SessionFailure
}) {
  const [lines, setLines] = useState<KeptLine[] | 'loading' | 'failed'>('loading')
  const [confirming, setConfirming] = useState<number | null>(null)
  const [removeFailed, setRemoveFailed] = useState(false)
  const load = useCallback((signal?: AbortSignal) => {
    setLines('loading')
    loadGuideLines(previous.key as KeepingCard, signal).then(setLines, (error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return
      reportSessionFailure(error, onSessionFailure)
      setLines('failed')
    })
  }, [previous.key, onSessionFailure])
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  const remove = async (id: number) => {
    setRemoveFailed(false)
    try {
      await removeGuideLine(id)
    } catch (error: unknown) {
      reportSessionFailure(error, onSessionFailure)
      if (!(error instanceof TrainingRequestError && error.code === 'line_not_found')) {
        setRemoveFailed(true)
        return
      }
    }
    setConfirming(null)
    setLines((current) => typeof current === 'string' ? current : current.filter((line) => line.id !== id))
  }

  if (lines === 'loading') return <div className={styles.waiting} aria-live="polite"><p>Loading your kept lines…</p></div>
  if (lines === 'failed') {
    return <div className={styles.waiting}>
      <p role="alert">Your kept lines could not be loaded.</p>
      <button type="button" className={layout.secondaryButton} onClick={() => load()}>Try again</button>
    </div>
  }
  if (lines.length === 0) {
    return <div className={styles.waiting}>
      <h3>No lines to continue yet</h3>
      <p>This card continues a line you keep from {previous.title}. Finish a line there and press "Keep".</p>
      <a href={guideCardHref(previous.key)}>Play {previous.title}</a>
    </div>
  }
  return <div className={styles.waiting} data-list>
    <h3>Choose a line to continue</h3>
    <p>Kept from {previous.title}, newest first. Stockfish plays its best move against you from where it ended.</p>
    {removeFailed && <p className={layout.error} role="alert">The line could not be removed. Try again.</p>}
    <ul className={styles.lines} aria-label={`Lines kept from ${previous.title}`}>
      {lines.map((line) => <li key={line.id}>
        <p className={styles.lineMoves}>{lineText(line.moves)}</p>
        <p className={styles.muted}>You play {titleCase(line.side)}, the {OPENING_NAMES[line.side]}.</p>
        <div className={styles.choices}>
          <button type="button" className={layout.primaryButton} onClick={() => onChoose(line)}>Continue this line</button>
          {confirming === line.id
            ? <>
              <span>Remove this line?</span>
              <button type="button" className={layout.secondaryButton} onClick={() => void remove(line.id)}>Remove</button>
              <button type="button" className={layout.secondaryButton} onClick={() => setConfirming(null)}>Keep it</button>
            </>
            : <button type="button" className={layout.secondaryButton} onClick={() => {
              setRemoveFailed(false)
              setConfirming(line.id)
            }}>Remove…</button>}
        </div>
      </li>)}
    </ul>
  </div>
}

/** A game's moves from the starting position, numbered: "1. d4 d5 2. Bf4". */
export function lineText(moves: readonly { san: string }[]) {
  return moves.map((move, index) => index % 2 === 0 ? `${index / 2 + 1}. ${move.san}` : move.san).join(' ')
}

/**
 * A card played against Stockfish's best moves: every owner move is judged at once, every move is
 * kept as a branch, and the line ends by the card's rule. An ended line can be kept for the next card.
 */
function CardGame({ card, guidance, start, onNewGame, onSessionFailure }: {
  card: GuideCard
  guidance: ReactNode
  start: GameStart
  onNewGame: () => void
  onSessionFailure: SessionFailure
}) {
  const ownerSide = start.side
  // The kept game's positions before this card's start, for a repetition; the start itself is the tree's root.
  const earlier = start.from === null ? [] : [START_FEN, ...start.from.moves.slice(0, -1).map((move) => move.fen)]
  const [tree, setTree] = useState<PlaythroughTree>(() => stockfishTree(start.fen))
  const [orientation, setOrientation] = useState<BoardOrientation>(ownerSide)
  const [request, setRequest] = useState<Request>({ kind: 'idle' })
  const [keeping, setKeeping] = useState<Keeping[]>([])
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

  /** Stockfish's first move, when the card starts with Stockfish to move. */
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
    if (started.current || sideToMove(root.fen) === ownerSide || root.children.length > 0) return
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
      // The line ends on the owner's move, so Stockfish's reply to it is not shown.
      const ending = endsCardLine(card.key, played.move.san, ownerMovesTo(tree, parent),
        [...earlier, ...positionsTo(tree, parent), played.move.fen])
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
  const lineEnd = cardLineEnd(card.key, tree, node, earlier)
  const deciding = node.by === 'owner' && node.judgement !== null && !node.judgement.playedBest
  const canMove = !pending && ending === 'none' && lineEnd === null && toMove === ownerSide
  const whiteFirst = sideToMove(root.fen) === 'white'
  const firstMove = Number(root.fen.split(' ')[5]) || 1
  const label = (item: PlaythroughNode) => numberedLabel(depthOf(tree, item) - 1, item.move?.san ?? '', whiteFirst, firstMove)
  const judged = node.by === 'owner' ? node : node.by === 'other' && node.parent !== null &&
    tree.nodes[node.parent].by === 'owner' ? tree.nodes[node.parent] : null
  const evaluation = evaluationAt(tree, node)
  const better = deciding ? node.judgement?.bestLine[0] ?? null : null
  const parent = node.parent === null ? null : tree.nodes[node.parent]
  const show = (id: number) => setTree((current) => goTo(current, id))
  const others = otherMoves(tree)
  const next = nextCard(card.key)
  const keepable = next !== null && ending === 'none' && (lineEnd?.kind === 'castled' || lineEnd?.kind === 'moves_done')
  const kept = keeping.find((entry) => entry.node === node.id) ?? null
  const boardLabel = [
    `${card.title} board`,
    node.move === null ? 'start position' : `after ${label(node)}`,
    `You play ${titleCase(ownerSide)}`,
  ].join(': ')

  const keep = async () => {
    if (next === null) return
    const moves: string[] = []
    for (let item: PlaythroughNode | null = node; item !== null && item.move !== null;
      item = item.parent === null ? null : tree.nodes[item.parent]) {
      moves.unshift(item.move.uci)
    }
    const id = node.id
    const update = (state: Keeping['state']) =>
      setKeeping((current) => [...current.filter((entry) => entry.node !== id), { node: id, state }])
    update('keeping')
    try {
      await keepGuideLine(card.key as KeepingCard, start.from === null ? { side: ownerSide } : { from: start.from.id }, moves)
      update('kept')
    } catch (error: unknown) {
      reportSessionFailure(error, onSessionFailure)
      update(error instanceof TrainingRequestError ? error.code as GuideFailure : 'unavailable')
    }
  }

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
                better={numberedLabel(depthOf(tree, judged) - 1, (judged.judgement as MoveJudgement).bestLine[0].san, whiteFirst, firstMove)}
                arrowShown={deciding} />}
            {node.by === 'other' && judged !== null && <p className={styles.muted}>Stockfish answered {label(node)}.</p>}
            {lineEnd?.kind === 'castled' && <p className={playStyles.feedback}>
              You castled on move {lineEnd.moveNumber}: the opening's job is done. Keep this line to continue it, step
              back to try another, or start a new game.
            </p>}
            {lineEnd?.kind === 'not_castled' && <p className={playStyles.warning}>
              {CASTLE_WITHIN_MOVES} moves without castling: your king is still in the centre. Step back and find a
              faster way to castle.
            </p>}
            {lineEnd?.kind === 'moves_done' && <p className={playStyles.feedback}>
              {lineEnd.moves} moves played: this card's part of the game is done. Keep this line to continue it, step
              back to try another, or start a new game.
            </p>}
            {lineEnd?.kind === 'draw' && <p className={playStyles.feedback}>{DRAW_TEXT[lineEnd.rule]}</p>}
            {ending !== 'none' && <p className={playStyles.feedback}>
              {ending === 'stalemate' ? 'Stalemate. The game is drawn.'
                : node.by === 'owner' ? 'Checkmate. You won the game.' : 'Checkmate. Stockfish won the game.'}
            </p>}
            {keepable && next !== null && <div className={styles.keep}>
              {kept?.state === 'kept'
                ? <p className={playStyles.feedback}>
                  Kept. Continue it in <a href={guideCardHref(next.key)}>{next.title}</a>.
                </p>
                : <button type="button" className={layout.primaryButton} disabled={kept?.state === 'keeping'}
                  onClick={() => void keep()}>
                  {kept?.state === 'keeping' ? 'Keeping…' : `Keep for ${next.title}`}
                </button>}
              {kept !== null && kept.state !== 'kept' && kept.state !== 'keeping' &&
                <p className={layout.error} role="alert">{keepFailureText(kept.state)}</p>}
            </div>}
            {judged !== null && judged.judgement !== null && judged.judgement.label !== 'none' &&
              <CoachPanel key={judged.id} card={coachCardAfter(judged.judgement.review, judged.fen, true)} />}
            {deciding && better !== null && <div className={playStyles.actions}>
              <button type="button" className={playStyles.primary} disabled={pending} onClick={() => {
                if (parent === null) return
                show(parent.id)
                void play(parent, better.uci)
              }}>Take back and play it</button>
              {node.children.length > 0 && <button type="button" onClick={() => {
                const following = node.next ?? node.children[0]
                if (following !== undefined) show(following)
              }}>Keep my move</button>}
            </div>}
          </section>
        </div>
      </div>
      <div className={layout.sideBox} data-area="right">
        <div className={layout.sideBoxInner}><ReasoningQuestions /></div>
      </div>
      <div className={layout.underBoard}>
        {start.from !== null && <>
          <h3 className={styles.recordTitle}>The line you continue</h3>
          <p className={styles.lineMoves}>{lineText(start.from.moves)}</p>
        </>}
        <h3 className={styles.recordTitle}>
          {CARD_MOVES[card.key] === undefined ? 'Moves' : `Moves in this card (${CARD_MOVES[card.key]} of yours)`}
        </h3>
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

function keepFailureText(failure: GuideFailure) {
  switch (failure) {
    case 'too_many':
      return 'This card already keeps 200 lines. Remove some from the next card\'s list to keep this one.'
    case 'line_not_found':
      return 'The line this game continues is no longer kept, so this one cannot be kept.'
    case 'not_ended':
      return 'This line has not ended by the card\'s rule, so it cannot be kept.'
    default:
      return 'The line could not be kept. Try again.'
  }
}

/** A tree whose replies always come from Stockfish, never from Masters theory. */
function stockfishTree(fen: string): PlaythroughTree {
  const tree = createTree(fen)
  return { ...tree, nodes: [{ ...tree.nodes[0], theory: false }] }
}
