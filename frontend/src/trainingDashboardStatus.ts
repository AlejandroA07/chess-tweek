import { useEffect, useState } from 'react'
import type { CardStatus } from './DashboardCards'
import { loadSavedGames } from './guidedGameApi'
import { loadOwnListCounts } from './ownPuzzleApi'
import { reportSessionFailure as reportPuzzleFailure } from './PuzzlePlayer'
import { PuzzleRequestError, type ListCount } from './puzzles'
import { loadOpeningsPuzzles, type OpeningsPuzzleOverview } from './openingsPuzzlesApi'
import { reportSessionFailure, type ConnectionState, type SessionFailure } from './thinkingPracticeParts'
import { KEEPING_CARDS, loadGuideCounts, type GuideCounts } from './thinkingGuideApi'

export type DashboardStatus = {
  game: CardStatus
  reasoning: CardStatus
  openings: CardStatus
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
}: {
  connectionState: ConnectionState
  onSessionFailure: SessionFailure
}): DashboardStatus | null {
  const connected = connectionState === 'connected'
  const [game, setGame] = useState<CardStatus>(LOADING)
  const [reasoning, setReasoning] = useState<CardStatus>(LOADING)
  const [openings, setOpenings] = useState<CardStatus>(LOADING)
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
    settle(loadGuideCounts(controller.signal), setGuide, guideText)
    return () => controller.abort()
  }, [connected, onSessionFailure])

  if (!connected) return null
  return { game, reasoning, openings, guide }
}

/** The Guided Reasoning status: how many Own Puzzles are in Hard to Solve. */
function hardToSolveText(counts: ListCount[]) {
  const count = counts.find((entry) => entry.list === 'hard_to_solve')?.puzzles ?? 0
  if (count === 0) return 'No Own Puzzles in Hard to Solve yet'
  return count === 1 ? '1 Own Puzzle in Hard to Solve' : `${count} Own Puzzles in Hard to Solve`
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

/** The Openings Puzzles status: each opening's percentage done, for example "London System 12% · Caro-Kann Defense 3% done". */
export function openingsText(overview: OpeningsPuzzleOverview) {
  if (overview.openings.every((opening) => opening.variations.every((variation) => variation.puzzles === 0))) {
    return 'No puzzles yet: import the Lichess puzzles in Admin'
  }
  return `${overview.openings.map((opening) => `${opening.name} ${opening.percentDone}%`).join(' · ')} done`
}

/** Puzzle requests have their own error type; every kind reports a lost session the same way. */
function reportFailure(error: unknown, onSessionFailure: SessionFailure) {
  if (error instanceof PuzzleRequestError) {
    reportPuzzleFailure(error, onSessionFailure)
    return
  }
  reportSessionFailure(error, onSessionFailure)
}
