import { useEffect, useState } from 'react'
import { loadSavedGames } from './guidedGameApi'
import { loadLoopOverview } from './puzzleLoopApi'
import { TrainingRequestError as CourseRequestError, loadProgress } from './training'
import type { Catalog, PracticeProgress } from './thinkingPracticeApi'
import { reportSessionFailure, type ConnectionState, type SessionFailure } from './thinkingPracticeParts'

/** One card's status line: still loading, a sentence, or a failure to load. */
export type CardStatus = { kind: 'loading' } | { kind: 'ready'; text: string } | { kind: 'failed' }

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
 * requested without it. Guided Reasoning reuses the catalog and progress Thinking Practice loads.
 */
export function useDashboardStatus({
  connectionState,
  catalog,
  progress,
  practiceState,
  onSessionFailure,
}: {
  connectionState: ConnectionState
  catalog: Catalog | null
  progress: PracticeProgress | null
  practiceState: 'loading' | 'ready' | 'failed'
  onSessionFailure: SessionFailure
}): DashboardStatus | null {
  const connected = connectionState === 'connected'
  const [game, setGame] = useState<CardStatus>(LOADING)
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
    settle(loadLoopOverview(controller.signal), setLoop, (overview) =>
      loopText(overview.counts.finishedExercises, overview.openExerciseId !== null))
    settle(loadProgress(controller.signal), setCourse, (loaded) =>
      `${loaded.completedLessons} of ${loaded.totalLessons} lessons completed`)
    return () => controller.abort()
  }, [connected, onSessionFailure])

  if (!connected) return null
  return { game, reasoning: reasoningStatus(catalog, progress, practiceState), loop, course }
}

function reasoningStatus(
  catalog: Catalog | null,
  progress: PracticeProgress | null,
  practiceState: 'loading' | 'ready' | 'failed',
): CardStatus {
  if (practiceState === 'loading') return LOADING
  if (catalog === null || progress === null) return FAILED
  const answerable = catalog.positions.filter((position) => position.stage !== 'worked_example')
  const answered = answerable.filter((position) => (progress[position.key]?.committed ?? 0) > 0)
  return { kind: 'ready', text: `${answered.length} of ${answerable.length} positions answered` }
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

/** Course requests have their own error type; both kinds report a lost session the same way. */
function reportFailure(error: unknown, onSessionFailure: SessionFailure) {
  if (error instanceof CourseRequestError &&
      (error.code === 'not_connected' || error.code === 'session_unavailable')) {
    onSessionFailure(error.code)
    return
  }
  reportSessionFailure(error, onSessionFailure)
}
