import type { BoardOrientation } from '../../shared/chess/ChessBoard'
import { isCount as isWholeNumber, isFen, isOneOf, isRecord, isText, isUci } from '../../shared/api/jsonChecks'
import { parseAttempt, PuzzleRequestError, read, send, type PuzzleAttempt } from './puzzles'

/**
 * The Openings Puzzles client (docs/specs/openings-puzzles.md): the London System and
 * Caro-Kann Defense variations, each with an Opening and a Middlegame package of library Puzzles.
 * Requests go through the Puzzle client, so a lost session is reported the same way.
 */

export type OpeningsPuzzlePhase = 'opening' | 'middlegame'
export const OPENINGS_PUZZLE_PHASES: readonly OpeningsPuzzlePhase[] = ['opening', 'middlegame']
/** The side the owner plays in an opening, which is the side to move in its puzzles. */
export type Side = BoardOrientation

export type OpeningsPuzzlePackage = {
  phase: OpeningsPuzzlePhase
  puzzles: number
  done: number
  solvedClean: number
  percentDone: number
  percentSolvedClean: number
}

export type OpeningsPuzzleVariation = {
  key: string
  name: string
  puzzles: number
  percentDone: number
  packages: OpeningsPuzzlePackage[]
}

export type OpeningsPuzzleOpening = {
  key: string
  name: string
  side: Side
  percentDone: number
  variations: OpeningsPuzzleVariation[]
}

/**
 * `preparing`: the index is being built in the background after startup, so the sizes are not yet
 * the current ones (docs/specs/platform-upgrade.md, Phase 4, Startup). `low` is inclusive and
 * `high` exclusive.
 */
export type OpeningsPuzzleOverview = {
  preparing: boolean
  low: number
  high: number
  openings: OpeningsPuzzleOpening[]
}

export type OpeningsPuzzleVariationDetail = {
  preparing: boolean
  opening: { key: string; name: string; side: Side }
  low: number
  high: number
  variation: OpeningsPuzzleVariation
  startingLine: { uci: string; san: string }[]
  startingFen: string
}

export type OpeningsPuzzleStep = { attempt: PuzzleAttempt; position: number; progress: OpeningsPuzzlePackage }

const BASE = '/api/training/openings-puzzles'
const SIDES: readonly Side[] = ['white', 'black']
const MAX_COUNT = 100_000_000

/** A variation key as the server writes it: a Lichess opening tag. */
export function isVariationKey(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value)
}

export async function loadOpeningsPuzzles(signal?: AbortSignal): Promise<OpeningsPuzzleOverview> {
  const value = await read(BASE, signal)
  if (!isRecord(value) || typeof value.preparing !== 'boolean' || !isRating(value.low) || !isRating(value.high) ||
      !Array.isArray(value.openings) || value.openings.length > 10) throw unavailable()
  return {
    preparing: value.preparing,
    low: value.low,
    high: value.high,
    openings: value.openings.map(parseOpening),
  }
}

export async function loadOpeningsPuzzleVariation(
  key: string, signal?: AbortSignal,
): Promise<OpeningsPuzzleVariationDetail> {
  const value = await read(`${BASE}/variations/${path(key)}`, signal)
  if (!isRecord(value) || typeof value.preparing !== 'boolean' || !isRecord(value.opening) || !isRating(value.low) || !isRating(value.high) ||
      !Array.isArray(value.startingLine) || value.startingLine.length > 60 || !isFen(value.startingFen)) {
    throw unavailable()
  }
  const opening = value.opening
  if (!isText(opening.key, 40) || !isText(opening.name, 120) || !isOneOf(opening.side, SIDES)) throw unavailable()
  const startingLine = value.startingLine.map((move) => {
    if (!isRecord(move) || !isUci(move.uci) || !isText(move.san, 10)) throw unavailable()
    return { uci: move.uci, san: move.san }
  })
  return {
    preparing: value.preparing,
    opening: { key: opening.key, name: opening.name, side: opening.side },
    low: value.low,
    high: value.high,
    variation: parseVariation(value.variation),
    startingLine,
    startingFen: value.startingFen,
  }
}

export async function nextOpeningsPuzzle(key: string, phase: OpeningsPuzzlePhase): Promise<OpeningsPuzzleStep> {
  const response = await send(`${BASE}/variations/${path(key)}/${checkedPhase(phase)}/attempts`)
  const value: unknown = await response.json()
  if (!isRecord(value) || !isCount(value.position) || value.position < 1) throw unavailable()
  return { attempt: parseAttempt(value.attempt), position: value.position, progress: parsePackage(value.progress) }
}

export async function restartOpeningsPuzzlePackage(key: string, phase: OpeningsPuzzlePhase): Promise<void> {
  await send(`${BASE}/variations/${path(key)}/${checkedPhase(phase)}/restart`)
}

function path(key: string) {
  if (!isVariationKey(key)) throw unavailable()
  return encodeURIComponent(key)
}

function checkedPhase(phase: OpeningsPuzzlePhase) {
  if (!OPENINGS_PUZZLE_PHASES.includes(phase)) throw unavailable()
  return phase
}

function parseOpening(value: unknown): OpeningsPuzzleOpening {
  if (!isRecord(value) || !isText(value.key, 40) || !isText(value.name, 120) || !isOneOf(value.side, SIDES) ||
      !isPercent(value.percentDone) || !Array.isArray(value.variations) || value.variations.length > 500) {
    throw unavailable()
  }
  return {
    key: value.key,
    name: value.name,
    side: value.side,
    percentDone: value.percentDone,
    variations: value.variations.map(parseVariation),
  }
}

function parseVariation(value: unknown): OpeningsPuzzleVariation {
  if (!isRecord(value) || !isVariationKey(value.key) || !isText(value.name, 200) || !isCount(value.puzzles) ||
      !isPercent(value.percentDone) || !Array.isArray(value.packages) ||
      value.packages.length !== OPENINGS_PUZZLE_PHASES.length) throw unavailable()
  const packages = value.packages.map(parsePackage)
  if (packages.some((entry, index) => entry.phase !== OPENINGS_PUZZLE_PHASES[index])) throw unavailable()
  return { key: value.key, name: value.name, puzzles: value.puzzles, percentDone: value.percentDone, packages }
}

function parsePackage(value: unknown): OpeningsPuzzlePackage {
  if (!isRecord(value) || !isOneOf(value.phase, OPENINGS_PUZZLE_PHASES) || !isCount(value.puzzles) ||
      !isCount(value.done) || !isCount(value.solvedClean) || !isPercent(value.percentDone) ||
      !isPercent(value.percentSolvedClean) || value.done > value.puzzles || value.solvedClean > value.done) {
    throw unavailable()
  }
  return {
    phase: value.phase,
    puzzles: value.puzzles,
    done: value.done,
    solvedClean: value.solvedClean,
    percentDone: value.percentDone,
    percentSolvedClean: value.percentSolvedClean,
  }
}

function isCount(value: unknown): value is number {
  return isWholeNumber(value) && value <= MAX_COUNT
}

function isPercent(value: unknown): value is number {
  return isCount(value) && value <= 100
}

function isRating(value: unknown): value is number {
  return isCount(value) && value <= 4100
}

function unavailable() {
  return new PuzzleRequestError('unavailable')
}
