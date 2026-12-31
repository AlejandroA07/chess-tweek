import { useEffect, useState } from 'react'
import type { CardStatus } from '../../shared/ui/DashboardCards'
import { loadSavedGames } from './guidedGameApi'
import { loadBotGames } from './playApi'
import { highestBeatenText } from './playText'
import { reportSessionFailure as reportPuzzleFailure } from '../puzzles/PuzzlePlayer'
import { PuzzleRequestError } from '../puzzles/puzzles'
import { loadTacticSizes, MIN_PUZZLES, type TacticSize } from '../puzzles/tacticsApi'
import { loadWoodpecker } from '../puzzles/woodpeckerApi'
import { woodpeckerText } from '../puzzles/woodpeckerText'
import { reportSessionFailure, type SessionFailure } from './thinkingPracticeParts'
import type { AccountAccess } from '../../shared/ui/AccountPending'

export type DashboardStatus = {
  game: CardStatus
  play: CardStatus
  tactics: CardStatus
  woodpecker: CardStatus
}

const LOADING: CardStatus = { kind: 'loading' }
const FAILED: CardStatus = { kind: 'failed' }

/**
 * The Practice dashboard's status lines. Nothing is requested until the local account
 * is open.
 */
export function useDashboardStatus({
  connectionState,
  onSessionFailure,
  attempt,
}: {
  connectionState: AccountAccess
  onSessionFailure: SessionFailure
  /** Raised by Try again: every status is read once more. */
  attempt: number
}): DashboardStatus | null {
  const connected = connectionState === 'connected'
  const [game, setGame] = useState<CardStatus>(LOADING)
  const [play, setPlay] = useState<CardStatus>(LOADING)
  const [tactics, setTactics] = useState<CardStatus>(LOADING)
  const [woodpecker, setWoodpecker] = useState<CardStatus>(LOADING)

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
    settle(loadBotGames(controller.signal), setPlay, (home) => highestBeatenText(home.ratings))
    settle(loadTacticSizes(controller.signal), setTactics, tacticsText)
    settle(loadWoodpecker(controller.signal), setWoodpecker, woodpeckerText)
    return () => controller.abort()
  }, [connected, onSessionFailure, attempt])

  if (!connected) return null
  return { game, play, tactics, woodpecker }
}

/** The Tactical recognition status: how many tactics have enough puzzles to play. */
export function tacticsText(sizes: TacticSize[]) {
  const puzzles = new Map<string, number>()
  for (const size of sizes) puzzles.set(size.tactic, (puzzles.get(size.tactic) ?? 0) + size.puzzles)
  const count = [...puzzles.values()].filter((total) => total >= MIN_PUZZLES).length
  return count === 0 ? 'No puzzles yet' : `${count} ${count === 1 ? 'tactic' : 'tactics'} to practise`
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
