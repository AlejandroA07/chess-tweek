import { useEffect, useState } from 'react'
import type { CardStatus } from '../../shared/ui/DashboardCards'
import { loadSavedGames } from './guidedGameApi'
import { loadOwnListCounts } from '../puzzles/ownPuzzleApi'
import { reportSessionFailure as reportPuzzleFailure } from '../puzzles/PuzzlePlayer'
import { PuzzleRequestError, type ListCount } from '../puzzles/puzzles'
import { loadOpeningsPuzzles } from '../puzzles/openingsPuzzlesApi'
import { loadForkFamilies, type ForkFamily } from '../puzzles/forkFamiliesApi'
import { reportSessionFailure, type ConnectionState, type SessionFailure } from './thinkingPracticeParts'
import { KEEPING_CARDS, loadGuideCounts, type GuideCounts } from './thinkingGuideApi'
import { openingsText } from '../puzzles/dashboardText'

export { openingsText } from '../puzzles/dashboardText'

export type DashboardStatus = {
  game: CardStatus
  reasoning: CardStatus
  openings: CardStatus
  families: CardStatus
  guide: CardStatus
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
  attempt,
}: {
  connectionState: ConnectionState
  onSessionFailure: SessionFailure
  /** Raised by Try again: every status is read once more. */
  attempt: number
}): DashboardStatus | null {
  const connected = connectionState === 'connected'
  const [game, setGame] = useState<CardStatus>(LOADING)
  const [reasoning, setReasoning] = useState<CardStatus>(LOADING)
  const [openings, setOpenings] = useState<CardStatus>(LOADING)
  const [families, setFamilies] = useState<CardStatus>(LOADING)
  const [guide, setGuide] = useState<CardStatus>(LOADING)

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
    settle(loadOpeningsPuzzles(controller.signal), setOpenings, openingsText)
    settle(loadForkFamilies(controller.signal), setFamilies, familiesText)
    settle(loadGuideCounts(controller.signal), setGuide, guideText)
    return () => controller.abort()
  }, [connected, onSessionFailure, attempt])

  if (!connected) return null
  return { game, reasoning, openings, families, guide }
}

/** The Guided Reasoning status: how many Own Puzzles are in Hard to Solve. */
function hardToSolveText(counts: ListCount[]) {
  const count = counts.find((entry) => entry.list === 'hard_to_solve')?.puzzles ?? 0
  if (count === 0) return 'No Own Puzzles in Hard to Solve yet'
  return count === 1 ? '1 Own Puzzle in Hard to Solve' : `${count} Own Puzzles in Hard to Solve`
}

/** The Fork families status: how many families there are to play. */
export function familiesText(families: ForkFamily[]) {
  if (families.length === 0) return 'No fork families yet'
  return families.length === 1 ? '1 family by forking piece' : `${families.length} families by forking piece`
}

/** The Thinking Guide status: how many lines are kept across its cards. */
export function guideText(counts: GuideCounts) {
  const total = KEEPING_CARDS.reduce((sum, card) => sum + counts[card], 0)
  if (total === 0) return 'Start with Opening Readiness'
  return total === 1 ? '1 line kept' : `${total} lines kept`
}

export function savedGamesText(count: number) {
  if (count === 0) return 'No saved games yet'
  return count === 1 ? '1 saved game' : `${count} saved games`
}

/** Puzzle requests have their own error type; every kind reports a lost session the same way. */
function reportFailure(error: unknown, onSessionFailure: SessionFailure) {
  if (error instanceof PuzzleRequestError) {
    reportPuzzleFailure(error, onSessionFailure)
    return
  }
  reportSessionFailure(error, onSessionFailure)
}
