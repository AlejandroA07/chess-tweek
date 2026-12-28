import type { StudyFailure } from './openingExplorer'

/** A move with its number even when Black plays it, such as "2… Nf6". */
export function numberedLabel(index: number, san: string, whiteFirst: boolean, firstMove: number) {
  const ply = whiteFirst ? index : index + 1
  return ply % 2 === 0 ? `${firstMove + ply / 2}. ${san}` : `${firstMove + (ply - 1) / 2}… ${san}`
}

/** A move with its number when White plays it, or when it opens a line with Black to move. */
export function moveLabel(index: number, san: string, whiteFirst: boolean, firstMove = 1) {
  const ply = whiteFirst ? index : index + 1
  if (ply % 2 === 0) return `${firstMove + ply / 2}. ${san}`
  return index === 0 ? `${firstMove + (ply - 1) / 2}… ${san}` : san
}

/** The text for a failed Lichess or study request. */
export function failureText(failure: StudyFailure, fallback: string) {
  switch (failure.kind) {
    case 'rate_limited':
      return `Lichess asked Chess Tweek to slow down. Try again in ${failure.retryAfterSeconds} seconds.`
    case 'lichess_unavailable':
      return 'Lichess could not be reached.'
    case 'invalid':
      return 'This variation could not be opened.'
    default:
      return fallback
  }
}

/** The text for a Stockfish problem: benchmark missing or outdated, busy, or not startable. */
export function engineFailureText(failure: StudyFailure) {
  switch (failure.kind) {
    case 'engine_profile_missing':
      return 'Run the Stockfish benchmark in Settings first, so Stockfish knows how long to think.'
    case 'engine_profile_outdated':
      return 'Stockfish was updated since its benchmark. Run the benchmark again in Settings.'
    case 'engine_busy':
      return 'Stockfish is busy with a game analysis. Try again when it finishes.'
    case 'engine_unavailable':
      return 'Stockfish could not be started. Check it in Settings.'
    default:
      return 'Stockfish could not finish looking at this position.'
  }
}

/** A side line named by its own first move, such as "2. c4": {@code branchPly} moves after the chapter's start. */
export function sideLineLabel(start: string, branchPly: number, firstSan: string) {
  const [, toMove, , , , firstMove] = start.split(' ')
  return numberedLabel(branchPly, firstSan, toMove === 'w', Number(firstMove) || 1)
}
