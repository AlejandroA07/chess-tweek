import { useEffect, useRef, useState } from 'react'
import styles from './GameReviewOpening.module.css'
import { moveLabel } from './GameReview'
import { guidedGameStartHref } from './guidedGameRoute'
import { explorerHref, START_FEN, studyHref } from './openingExplorer'
import {
  LeftTheoryRequestError,
  openingAt,
  requestLeftTheory,
  type GameReview,
  type LeftTheory,
  type LeftTheoryFailure,
  type Severity,
} from './reviewData'
import { verdictFor, type Verdict } from './theoryVerdict'

/** A position of the game shown with one move's squares marked and, optionally, one arrow. */
export type BoardMark = { index: number; highlight: string; arrow: string | null; caption: string }

type SearchState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'found'; result: LeftTheory }
  | { kind: 'failed'; failure: Exclude<LeftTheoryFailure, { kind: 'not_connected' }> }

type LeftResult = Extract<LeftTheory, { status: 'left_theory' }>

const SEVERITY_TEXT: Record<Exclude<Severity, 'none'>, string> = {
  inaccuracy: 'an inaccuracy',
  mistake: 'a mistake',
  blunder: 'a blunder',
}

/**
 * The opening context of a reviewed game: the name from the bundled opening table at the shown
 * position, which needs no network, and, only when the owner asks, the first move by either side
 * that left Lichess Masters theory, with Stockfish's stored verdicts and marks on the board.
 */
export function GameReviewOpening({
  review,
  index,
  onShowOnBoard,
  onLeftTheory,
  onSessionFailure,
}: {
  review: GameReview
  index: number
  onShowOnBoard: (mark: BoardMark) => void
  onLeftTheory: (ply: number | null) => void
  onSessionFailure: (failure: 'not_connected') => void
}) {
  const { game, plies, openings } = review
  const [search, setSearch] = useState<SearchState>({ kind: 'idle' })
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const current = openingAt(openings, index)
  const find = () => {
    setSearch({ kind: 'checking' })
    requestLeftTheory(game, plies.length)
      .then((result) => {
        if (!mounted.current) return
        setSearch({ kind: 'found', result })
        onLeftTheory(result.status === 'left_theory' ? result.move.ply : null)
      })
      .catch((error: unknown) => {
        if (!mounted.current) return
        const failure: LeftTheoryFailure = error instanceof LeftTheoryRequestError ? error.failure : { kind: 'unavailable' }
        if (failure.kind === 'not_connected') {
          onSessionFailure('not_connected')
          return
        }
        setSearch({ kind: 'failed', failure })
      })
  }
  const label = (ply: number) => moveLabel(ply, plies[ply - 1].san)

  return (
    <div className={styles.opening}>
      <h3 className={styles.heading}>Opening</h3>
      {current === null ? (
        <p className={styles.muted}>
          {index === 0 ? 'Starting position.' : 'No named opening yet.'}
        </p>
      ) : (
        <>
          <p className={styles.name}>
            <span className={styles.eco}>{current.eco}</span> {current.name}
          </p>
          {current.ply !== index && current.ply > 0 && (
            <p className={styles.muted}>Last named position: after {label(current.ply)}.</p>
          )}
        </>
      )}

      {search.kind === 'found' ? (
        search.result.status === 'in_theory' ? (
          <div className={styles.result} role="status">
            <p>{inTheoryText(search.result.checkedPlies)}</p>
            {search.result.stale && <StaleNote />}
          </div>
        ) : (
          <LeftTheoryResult
            result={search.result}
            review={review}
            label={label}
            onShowOnBoard={onShowOnBoard}
            explorerLink={explorerHref(theoryRoute(review, search.result.move.ply))}
            studyLink={studyHref(theoryRoute(review, search.result.move.ply))}
          />
        )
      ) : (
        <div className={styles.action}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={find}
            disabled={search.kind === 'checking'}
            aria-busy={search.kind === 'checking'}
          >
            {search.kind === 'checking' ? 'Checking Masters games…' : search.kind === 'failed' ? 'Try again' : 'Find where theory ended'}
          </button>
          {search.kind === 'failed' ? (
            <p className={styles.warning} role="alert">{failureText(search.failure)}</p>
          ) : (
            <p className={styles.muted}>
              Asks the Lichess Masters database about the first 15 moves of both sides. Answers are saved, so asking again is quick.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function LeftTheoryResult({
  result,
  review,
  label,
  onShowOnBoard,
  explorerLink,
  studyLink,
}: {
  result: LeftResult
  review: GameReview
  label: (ply: number) => string
  onShowOnBoard: (mark: BoardMark) => void
  explorerLink: string
  studyLink: string
}) {
  const { move } = result
  const moveText = label(move.ply)
  const verdict = verdictFor(review, move.ply)
  const replyPly = move.byOwner || move.ply >= review.plies.length ? null : move.ply + 1
  const replyVerdict = replyPly === null ? null : verdictFor(review, replyPly)
  const before = `Before ${moveText}. Marked squares: ${moveText}, played in the game.`

  const showMain = (main: LeftResult['move']['mainMoves'][number]) => onShowOnBoard({
    index: move.ply - 1,
    highlight: move.uci,
    arrow: main.uci,
    caption: `${before} Arrow: ${main.san}, a main Masters move.`,
  })
  const showStockfish = (best: { san: string; uci: string }) => onShowOnBoard({
    index: move.ply - 1,
    highlight: move.uci,
    arrow: best.uci,
    caption: `${before} Arrow: ${best.san}, Stockfish's best move.`,
  })
  // The position after the owner's reply, with the reply's squares marked and its arrow drawn.
  const showReply = () => {
    if (replyPly === null) return
    const reply = review.plies[replyPly - 1]
    onShowOnBoard({
      index: replyPly,
      highlight: reply.uci,
      arrow: reply.uci,
      caption: `After your reply ${label(replyPly)}. Marked squares and arrow: ${label(replyPly)}, played in the game.`,
    })
  }
  const betterReply = replyVerdict?.kind === 'judged' && !replyVerdict.playedBest ? replyVerdict : null
  // The position before the owner's reply, with the reply's squares marked and Stockfish's move as the arrow.
  const showBetterReply = () => {
    if (replyPly === null || betterReply === null) return
    const replyText = label(replyPly)
    onShowOnBoard({
      index: replyPly - 1,
      highlight: review.plies[replyPly - 1].uci,
      arrow: betterReply.bestUci,
      caption: `Before your reply ${replyText}. Marked squares: ${replyText}, played in the game. Arrow: ${betterReply.bestSan}, Stockfish's best reply.`,
    })
  }
  const stockfishBest = verdict?.kind === 'judged' && !verdict.playedBest
    ? { san: verdict.bestSan, uci: verdict.bestUci }
    : null

  return (
    <div className={styles.result} role="status">
      <p>
        <strong>
          {move.byOwner ? 'You' : 'Your opponent'} left Masters theory with <span className={styles.notation}>{moveText}</span>.
        </strong>
        {' '}{playedText(move.playedGames)}
      </p>
      <p>{verdictText(verdict)}</p>
      {replyPly !== null && (
        <p>{replyText(replyVerdict, label(replyPly))}</p>
      )}
      {result.stale && <StaleNote />}

      {move.mainMoves.length > 0 && (
        <>
          <p className={styles.listTitle}>Main Masters moves instead of {moveText}</p>
          <ul className={styles.mainMoves}>
            {move.mainMoves.map((main) => (
              <li key={main.uci}>
                <button type="button" className={styles.moveButton} onClick={() => showMain(main)}>
                  Show {main.san} on the board
                </button>
                <span className={styles.muted}>{main.games.toLocaleString('en-US')} {main.games === 1 ? 'game' : 'games'}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => move.mainMoves.length > 0
            ? showMain(move.mainMoves[0])
            : stockfishBest !== null
              ? showStockfish(stockfishBest)
              : onShowOnBoard({ index: move.ply - 1, highlight: move.uci, arrow: null, caption: before })}
        >
          Show on the board
        </button>
        {stockfishBest !== null && (
          <button type="button" className={styles.secondaryButton} onClick={() => showStockfish(stockfishBest)}>
            Show Stockfish's move
          </button>
        )}
        {replyPly !== null && (
          <button type="button" className={styles.secondaryButton} onClick={showReply}>
            Show your reply
          </button>
        )}
        {betterReply !== null && (
          <button type="button" className={styles.secondaryButton} onClick={showBetterReply}>
            Show Stockfish's reply
          </button>
        )}
        <a className={styles.link} href={studyLink}>Study this variation</a>
        <a className={styles.link} href={explorerLink}>Open in the explorer</a>
        <a className={styles.link} href={guidedGameLink(review, move)}>Play on in Guided Game</a>
      </div>
    </div>
  )
}

/**
 * A Guided Game from where theory ended, as the owner's side. When the owner left theory, the game
 * starts before that move, to choose it again; when the opponent did, it starts after their move,
 * so the owner answers it.
 */
function guidedGameLink(review: GameReview, move: { ply: number; byOwner: boolean }) {
  const mover = review.plies[move.ply - 1].color
  const side = move.byOwner ? mover : mover === 'white' ? 'black' : 'white'
  const played = move.byOwner ? move.ply - 1 : move.ply
  return guidedGameStartHref({
    position: {
      from: review.initialFen === START_FEN ? null : review.initialFen,
      moves: review.plies.slice(0, played).map((item) => item.uci),
    },
    side,
  })
}

/** The game's position before the move that left theory, as an explorer or study route. */
function theoryRoute(review: GameReview, ply: number) {
  return {
    from: review.initialFen === START_FEN ? null : review.initialFen,
    moves: review.plies.slice(0, ply - 1).map((item) => item.uci),
  }
}

function StaleNote() {
  return <p className={styles.warning}>Some answers are saved copies, because Lichess could not be reached.</p>
}

function playedText(playedGames: number | null) {
  if (playedGames === null) return 'It is not among the 12 most played Masters moves there.'
  if (playedGames === 0) return 'No Masters game has this move there.'
  return 'Only 1 Masters game has this move there.'
}

function verdictText(verdict: Verdict | null) {
  if (verdict === null) return "Analyze this game to see Stockfish's verdict on this move."
  if (verdict.kind === 'swing') {
    return `Stockfish: your expected score went from ${verdict.ownerBefore}% to ${verdict.ownerAfter}%.`
  }
  if (verdict.playedBest) return 'Stockfish: this was its best move.'
  if (verdict.label === 'none') return `Stockfish: a good move; its first choice was ${verdict.bestSan}.`
  return `Stockfish: ${SEVERITY_TEXT[verdict.label]}. Its best move was ${verdict.bestSan}.`
}

function replyText(verdict: Verdict | null, reply: string) {
  if (verdict === null) return `Analyze My Moves to see Stockfish's verdict on your reply ${reply}.`
  if (verdict.kind === 'swing') {
    return `Your reply ${reply}: your expected score went from ${verdict.ownerBefore}% to ${verdict.ownerAfter}%.`
  }
  if (verdict.playedBest) return `Your reply ${reply}: Stockfish's best move.`
  if (verdict.label === 'none') return `Your reply ${reply}: a good move; Stockfish's first choice was ${verdict.bestSan}.`
  return `Your reply ${reply}: ${SEVERITY_TEXT[verdict.label]}. Stockfish's best move was ${verdict.bestSan}.`
}

function inTheoryText(checkedPlies: number) {
  if (checkedPlies === 0) return 'There were no moves to check.'
  if (checkedPlies === 30) return 'The first 15 moves of both sides followed Masters theory: each was played in at least 2 Masters games.'
  return 'Every move of this game followed Masters theory: each was played in at least 2 Masters games.'
}

function failureText(failure: Exclude<LeftTheoryFailure, { kind: 'not_connected' }>) {
  switch (failure.kind) {
    case 'rate_limited':
      return `Lichess is limiting explorer requests. Try again in ${failure.retryAfterSeconds} seconds. The opening name does not need Lichess.`
    case 'lichess_unavailable':
      return 'Lichess Masters could not be reached. The opening name does not need Lichess.'
    case 'session_unavailable':
      return 'Lichess could not confirm your session. Try again shortly.'
    case 'unavailable':
      return 'Where theory ended could not be found. Try again.'
  }
}
