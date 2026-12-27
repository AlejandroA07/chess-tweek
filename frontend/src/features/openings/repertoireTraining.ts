// The rules of repertoire training (docs/specs/my-repertoires.md, rules 10 to 16), apart from the
// page: which lines a repertoire holds, what a move of the owner's means, and what the other side
// may reply. Only saved moves are used; training never changes a repertoire.
import { positionKey } from '../../shared/chess/boardPosition'
import { START_FEN } from './explorerRoutes'
import type { Repertoire, RepertoireColor } from './repertoireApi'

/** One move of a line, with the position after it. */
export type TrainingStep = { uci: string; san: string; fen: string }

/** A line from the first move of the game to the last saved move; `id` is its moves. */
export type TrainingLine = { id: string; color: RepertoireColor; steps: TrainingStep[] }

/** The lines finished in this round, and the moves on the board. */
export type TrainingRound = { done: string[]; moves: string[] }

export const NEW_ROUND: TrainingRound = { done: [], moves: [] }

/** The longest line the board takes (`ExplorerLine` in the backend). */
export const MAX_LINE = 200

/**
 * Every line of a repertoire, in saved order. `start` are the moves to its start position. Moves
 * are kept by position, so two move orders can share what follows: the replies after a shared
 * position are all trained through the first order, and the first of them through the others.
 * Otherwise a repertoire with many move orders would have far more lines than moves.
 */
export function linesOf(repertoire: Repertoire, start: readonly TrainingStep[]): TrainingLine[] {
  const byFrom = new Map<string, Repertoire['moves']>()
  for (const move of repertoire.moves) {
    const from = positionKey(move.from)
    byFrom.set(from, [...byFrom.get(from) ?? [], move])
  }
  const lines: TrainingLine[] = []
  const expanded = new Set<string>()
  const walk = (key: string, steps: TrainingStep[], passed: ReadonlySet<string>) => {
    // A line never returns to a position it passed.
    const onward = steps.length >= MAX_LINE ? [] : (byFrom.get(key) ?? []).filter((move) => !passed.has(positionKey(move.to)))
    if (onward.length === 0) {
      if (steps.length > start.length) {
        lines.push({ id: steps.map((step) => step.uci).join(','), color: repertoire.repertoire.color, steps })
      }
      return
    }
    const followed = expanded.has(key) ? onward.slice(0, 1) : onward
    expanded.add(key)
    for (const move of followed) {
      const to = positionKey(move.to)
      walk(to, [...steps, { uci: move.uci, san: move.san, fen: move.to }], new Set([...passed, to]))
    }
  }
  const startKey = positionKey(repertoire.startFen)
  walk(startKey, [...start], new Set([startKey]))
  return lines
}

/** The lines without repeats: two repertoires may hold the same one. */
export function distinctLines(lines: readonly TrainingLine[]): TrainingLine[] {
  return [...new Map(lines.map((line) => [`${line.color} ${line.id}`, line])).values()]
}

/** The lines that go on from the moves on the board. */
function onwardFrom(lines: readonly TrainingLine[], moves: readonly string[]) {
  return lines.filter((line) => line.steps.length > moves.length && moves.every((move, index) => line.steps[index].uci === move))
}

function openLines(lines: readonly TrainingLine[], round: TrainingRound) {
  const done = new Set(round.done)
  return onwardFrom(lines.filter((line) => !done.has(line.id)), round.moves)
}

/** The different next moves of the lines still to finish, in saved order. */
export function nextMoves(lines: readonly TrainingLine[], round: TrainingRound): TrainingStep[] {
  const steps = openLines(lines, round).map((line) => line.steps[round.moves.length])
  return [...new Map(steps.map((step) => [step.uci, step])).values()]
}

/** The moves on the board with their positions; null when no line holds them any more. */
export function shownSteps(lines: readonly TrainingLine[], moves: readonly string[]): TrainingStep[] | null {
  if (moves.length === 0) return []
  const line = lines.find((entry) => moves.every((move, index) => entry.steps[index]?.uci === move))
  return line === undefined ? null : line.steps.slice(0, moves.length)
}

/**
 * What a move of the owner's is: `right`; `finished` when only lines finished in this round play it;
 * `other_order` when a line plays it in this position but came to it another way; or `wrong`.
 */
export type MoveJudgement = 'right' | 'finished' | 'other_order' | 'wrong'

export function judgeMove(lines: readonly TrainingLine[], round: TrainingRound, uci: string): MoveJudgement {
  if (nextMoves(lines, round).some((step) => step.uci === uci)) return 'right'
  const at = round.moves.length
  if (onwardFrom(lines, round.moves).some((line) => line.steps[at].uci === uci)) return 'finished'
  const here = positionKey(shownSteps(lines, round.moves)?.at(-1)?.fen ?? START_FEN)
  return lines.some((line) => line.steps.some((step, index) => positionKey(step.fen) === here && line.steps[index + 1]?.uci === uci))
    ? 'other_order' : 'wrong'
}

/** The round after a move of a line; a line is finished when its last move is on the board. */
export function withMove(lines: readonly TrainingLine[], round: TrainingRound, uci: string): TrainingRound {
  const moves = [...round.moves, uci]
  const id = moves.join(',')
  const finished = lines.some((line) => line.id === id) && !round.done.includes(id)
  return { done: finished ? [...round.done, id] : round.done, moves }
}

/** The reply played in the most games; those without a count come last, in saved order. */
export function mostCommon(replies: readonly TrainingStep[], games: ReadonlyMap<string, number>): TrainingStep {
  return replies.reduce((best, step) => (games.get(step.uci) ?? 0) > (games.get(best.uci) ?? 0) ? step : best)
}

export type ReplyOrder = 'common' | 'random'

const ORDER_KEY = 'repertoire-training-order'
const roundKey = (name: string) => `repertoire-training-round ${name}`

/**
 * A round is kept in the browser's session storage: it goes on after leaving the page or reloading
 * it, and is gone when the app's tab closes. Unreadable storage means a new round.
 */
export function savedRound(name: string): TrainingRound {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(roundKey(name)) ?? 'null')
    if (typeof value !== 'object' || value === null || !('done' in value) || !('moves' in value)) return NEW_ROUND
    const { done, moves } = value
    return isTexts(done) && isTexts(moves) ? { done, moves } : NEW_ROUND
  } catch {
    return NEW_ROUND
  }
}

export function saveRound(name: string, round: TrainingRound) {
  store(roundKey(name), JSON.stringify(round))
}

export function savedOrder(): ReplyOrder {
  try {
    return sessionStorage.getItem(ORDER_KEY) === 'random' ? 'random' : 'common'
  } catch {
    return 'common'
  }
}

export function saveOrder(order: ReplyOrder) {
  store(ORDER_KEY, order)
}

function store(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    // Without storage the round lasts as long as the page.
  }
}

function isTexts(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}
