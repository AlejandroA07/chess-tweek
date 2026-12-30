// The moves Lichess players chose in a position, shown by Guided Game. Moved from GuidedGame.tsx.
import { useEffect, useId, useState } from 'react'
import { NeedsPiece } from '../../shared/ui/NeedsPiece'
import { ExplorerRequestError, fetchLichess, games as gameCount, percent, type ExplorerMove } from '../openings/openingExplorer'
import { normalCastling } from './guidedGamePosition'
import { COMMON_REPLY_PLAYERS, type PlayerRange } from './guidedGameText'
import styles from './ThinkingPractice.module.css'

const LOOKUP_WAIT_MS = 200

/**
 * What Lichess Rapid players of the given ratings played in a position, the most played first, with the
 * move played in the game marked. With {@code onChoose}, each move is a button that plays it.
 */
export function CommonMoves({
  fen,
  played,
  title,
  players = COMMON_REPLY_PLAYERS,
  onChoose,
}: {
  fen: string
  played: string | null
  title: string
  /** The same object for as long as the ratings are the same. */
  players?: PlayerRange
  onChoose: ((move: string) => void) | null
}) {
  const [state, setState] = useState<ExplorerMove[] | 'loading' | 'failed' | 'needs-lichess'>('loading')
  // Raised by Try again: the moves are asked for once more.
  const [attempt, setAttempt] = useState(0)
  const id = useId()

  useEffect(() => {
    const controller = new AbortController()
    // A moment's wait, so stepping quickly through a game asks only for the position it stops at.
    const wait = window.setTimeout(() => void fetchLichess(fen, ['rapid'], players.groups, controller.signal)
      .then((statistics) => setState(statistics.moves
        .filter((move) => gameCount(move.results) > 0)
        .sort((first, second) => gameCount(second.results) - gameCount(first.results))))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setState(error instanceof ExplorerRequestError && error.failure.kind === 'not_connected' ? 'needs-lichess' : 'failed')
      }), LOOKUP_WAIT_MS)
    return () => {
      window.clearTimeout(wait)
      controller.abort()
    }
  }, [fen, attempt, players])

  const total = typeof state === 'object' ? state.reduce((sum, move) => sum + gameCount(move.results), 0) : 0
  return (
    <section className={styles.commonMovesBlock} aria-labelledby={id}>
      <h4 id={id}>{title}</h4>
      {state === 'loading' && <p className={styles.reason} role="status">Loading the most played moves…</p>}
      {state === 'needs-lichess' && <NeedsPiece piece="lichess" />}
      {state === 'failed' && (
        <div role="status">
          <p className={styles.reason}>The most played moves could not be loaded from Lichess.</p>
          <button className={styles.textButton} type="button" onClick={() => {
            setState('loading')
            setAttempt((count) => count + 1)
          }}>Try again</button>
        </div>
      )}
      {typeof state === 'object' && state.length === 0 && (
        <p className={styles.reason}>No players at {players.text} reached this position in Lichess Rapid games.</p>
      )}
      {typeof state === 'object' && state.length > 0 && (
        <table className={styles.commonMovesTable}>
          <caption className={styles.visuallyHidden}>{title}: the most played moves at {players.text}</caption>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Move</th>
              <th scope="col">Games</th>
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {state.map((move, index) => {
              const isPlayed = played !== null && (move.uci === played || normalCastling(move.uci) === played)
              const count = gameCount(move.results)
              return (
                <tr key={move.uci} data-played={isPlayed || undefined}>
                  <td className={styles.move}>{index + 1}</td>
                  <th scope="row" className={styles.move}>
                    {onChoose === null ? move.san : (
                      <button className={styles.playMove} type="button" aria-label={`Play ${move.san}`} onClick={() => onChoose(normalCastling(move.uci))}>
                        {move.san}
                      </button>
                    )}
                    {isPlayed && <span className={styles.playedMark}> played</span>}
                  </th>
                  <td className={styles.move}>{count.toLocaleString('en-US')}</td>
                  <td className={styles.move}>{percent(count, total)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}
