import { useEffect, useRef, useState } from 'react'
import styles from './GameReviewOpening.module.css'
import { moveLabel } from './GameReview'
import { explorerHref, START_FEN } from './openingExplorer'
import type { GameRef } from './gameRef'
import {
  LeftTheoryRequestError,
  openingAt,
  requestLeftTheory,
  type LeftTheory,
  type LeftTheoryFailure,
  type NamedOpening,
  type Ply,
} from './reviewData'

type SearchState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'found'; result: LeftTheory }
  | { kind: 'failed'; failure: Exclude<LeftTheoryFailure, { kind: 'not_connected' }> }

/**
 * The opening context of a reviewed game: the name from the bundled opening table at the shown
 * position, which needs no network, and, only when the owner asks, the first own move that left
 * Lichess Masters theory.
 */
export function GameReviewOpening({
  game,
  initialFen,
  plies,
  openings,
  index,
  onShowPosition,
  onSessionFailure,
}: {
  game: GameRef
  initialFen: string
  plies: Ply[]
  openings: NamedOpening[]
  index: number
  onShowPosition: (index: number) => void
  onSessionFailure: (failure: 'not_connected') => void
}) {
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
        if (mounted.current) setSearch({ kind: 'found', result })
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
        <LeftTheoryResult
          result={search.result}
          label={label}
          onShowPosition={onShowPosition}
          explorerLink={explorerHref({
            from: initialFen === START_FEN ? null : initialFen,
            moves: search.result.status === 'left_theory'
              ? plies.slice(0, search.result.move.ply - 1).map((ply) => ply.uci)
              : [],
          })}
        />
      ) : (
        <div className={styles.action}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={find}
            disabled={search.kind === 'checking'}
            aria-busy={search.kind === 'checking'}
          >
            {search.kind === 'checking' ? 'Checking Masters games…' : search.kind === 'failed' ? 'Try again' : 'Find where I left theory'}
          </button>
          {search.kind === 'failed' ? (
            <p className={styles.warning} role="alert">{failureText(search.failure)}</p>
          ) : (
            <p className={styles.muted}>
              Asks the Lichess Masters database about your first 15 moves. Answers are saved, so asking again is quick.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function LeftTheoryResult({
  result,
  label,
  onShowPosition,
  explorerLink,
}: {
  result: LeftTheory
  label: (ply: number) => string
  onShowPosition: (index: number) => void
  explorerLink: string
}) {
  const staleNote = result.stale && (
    <p className={styles.warning}>Some answers are saved copies, because Lichess could not be reached.</p>
  )
  if (result.status === 'in_theory') {
    return (
      <div className={styles.result} role="status">
        <p>{inTheoryText(result.checkedMoves)}</p>
        {staleNote}
      </div>
    )
  }
  const { move } = result
  return (
    <div className={styles.result} role="status">
      <p>
        <strong>You left Masters theory with <span className={styles.notation}>{label(move.ply)}</span>.</strong>
        {' '}{playedText(move.playedGames)}
      </p>
      {move.opponentLeftFirst && move.ply > 1 && (
        <p>
          {move.positionGames === 0 ? 'No Masters game reached the position before it' : 'Only 1 Masters game reached the position before it'}
          , so <span className={styles.notation}>{label(move.ply - 1)}</span> had already left theory.
        </p>
      )}
      {move.mainMoves.length > 0 && (
        <>
          <p className={styles.listTitle}>Main Masters moves there</p>
          <ul className={styles.mainMoves}>
            {move.mainMoves.map((main) => (
              <li key={main.uci}>
                <span className={styles.notation}>{main.san}</span>
                {' · '}{main.games.toLocaleString('en-US')} {main.games === 1 ? 'game' : 'games'}
              </li>
            ))}
          </ul>
        </>
      )}
      {staleNote}
      <div className={styles.actions}>
        <button type="button" className={styles.secondaryButton} onClick={() => onShowPosition(move.ply - 1)}>
          Show the position
        </button>
        <a className={styles.link} href={explorerLink}>Open in the explorer</a>
      </div>
    </div>
  )
}

function playedText(playedGames: number | null) {
  if (playedGames === null) return 'It is not among the 12 most played Masters moves there.'
  if (playedGames === 0) return 'No Masters game has this move there.'
  return 'Only 1 Masters game has this move there.'
}

function inTheoryText(checkedMoves: number) {
  if (checkedMoves === 0) return 'You made no moves to check.'
  if (checkedMoves === 15) return 'Your first 15 moves all followed Masters theory: each was played in at least 2 Masters games.'
  return `All ${checkedMoves} of your moves followed Masters theory: each was played in at least 2 Masters games.`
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
      return 'Where you left theory could not be found. Try again.'
  }
}
