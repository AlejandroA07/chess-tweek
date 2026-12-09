import { useEffect, useState } from 'react'
import type { CardStatus } from './DashboardCards'
import { loadSavedGames } from './guidedGameApi'
import { loadOwnListCounts } from './ownPuzzleApi'
import { reportSessionFailure as reportPuzzleFailure } from './PuzzlePlayer'
import { PuzzleRequestError, type ListCount } from './puzzles'
import { loadLoopOverview } from './puzzleLoopApi'
import { TrainingRequestError as CourseRequestError, loadProgress } from './training'
import { reportSessionFailure, type ConnectionState, type SessionFailure } from './thinkingPracticeParts'

export type DashboardStatus = {
  game: CardStatus
  reasoning: CardStatus
  loop: CardStatus
  course: CardStatus
}

const LOADING: CardStatus = { kind: 'loading' }
const FAILED: CardStatus = { kind: 'failed' }

/**
 * The Training dashboard's status lines. Saved progress needs the Lichess connection, so nothing is
 * requested without it. Guided Reasoning counts the Own Puzzles in Hard to Solve, which it practises.
 */
export function useDashboardStatus({
  connectionState,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  onSessionFailure: SessionFailure
}): DashboardStatus | null {
  const connected = connectionState === 'connected'
  const [game, setGame] = useState<CardStatus>(LOADING)
  const [reasoning, setReasoning] = useState<CardStatus>(LOADING)
  const [loop, setLoop] = useState<CardStatus>(LOADING)
  const [course, setCourse] = useState<CardStatus>(LOADING)

  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    const settle = <T,>(
      request: Promise<T>,
      set: (status: CardStatus) => void,
      text: (value: T) => string,
    ) => {
      set(LOADING)
      request
        .then((value) => set({ kind: 'ready', text: text(value) }))
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return
          reportFailure(error, onSessionFailure)
          set(FAILED)
        })
    }
    settle(loadSavedGames(controller.signal), setGame, (saved) => savedGamesText(saved.games.length))
    settle(loadOwnListCounts(controller.signal), setReasoning, hardToSolveText)
    settle(loadLoopOverview(controller.signal), setLoop, (overview) =>
      loopText(overview.counts.finishedExercises, overview.openExerciseId !== null))
    settle(loadProgress(controller.signal), setCourse, (loaded) =>
      `${loaded.completedLessons} of ${loaded.totalLessons} lessons completed`)
    return () => controller.abort()
  }, [connected, onSessionFailure])

  if (!connected) return null
  return { game, reasoning, loop, course }
}

/** The Guided Reasoning status: how many Own Puzzles are in Hard to Solve. */
export function hardToSolveText(counts: ListCount[]) {
  const count = counts.find((entry) => entry.list === 'hard_to_solve')?.puzzles ?? 0
  if (count === 0) return 'No Own Puzzles in Hard to Solve yet'
  return count === 1 ? '1 Own Puzzle in Hard to Solve' : `${count} Own Puzzles in Hard to Solve`
}

export function savedGamesText(count: number) {
  if (count === 0) return 'No saved games yet'
  return count === 1 ? '1 saved game' : `${count} saved games`
}

export function loopText(finished: number, open: boolean) {
  const done = finished === 0
    ? 'No exercises finished yet'
    : finished === 1 ? '1 exercise finished' : `${finished} exercises finished`
  return open ? `${done}; one in progress` : done
}

/** Course and puzzle requests have their own error types; every kind reports a lost session the same way. */
function reportFailure(error: unknown, onSessionFailure: SessionFailure) {
  if (error instanceof PuzzleRequestError) {
    reportPuzzleFailure(error, onSessionFailure)
    return
  }
  if (error instanceof CourseRequestError &&
      (error.code === 'not_connected' || error.code === 'session_unavailable')) {
    onSessionFailure(error.code)
    return
  }
  reportSessionFailure(error, onSessionFailure)
}
