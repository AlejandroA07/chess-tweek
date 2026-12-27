import type {
  OpeningsPuzzlesNextResponse,
  OpeningsPuzzlesOpeningResponse,
  OpeningsPuzzlesOverviewResponse,
  OpeningsPuzzlesPackageResponse,
  OpeningsPuzzlesVariationResponse,
  VariationDetailResponse,
  VariationPhase,
} from '../../shared/api/apiTypes'
import { PuzzleRequestError, read, send } from './puzzles'

/**
 * The Openings Puzzles client (docs/specs/openings-puzzles.md): the openings on the owner's
 * cards and their variations, each with an Opening and a Middlegame package of library Puzzles.
 * Requests go through the Puzzle client, so a lost session is reported the same way.
 */

// The response shapes are generated from the backend's records (spec 5.4).
export type OpeningsPuzzlePhase = VariationPhase
export const OPENINGS_PUZZLE_PHASES: readonly OpeningsPuzzlePhase[] = ['opening', 'middlegame']
export type OpeningsPuzzlePackage = OpeningsPuzzlesPackageResponse

export type OpeningsPuzzleVariation = OpeningsPuzzlesVariationResponse

export type OpeningsPuzzleOpening = OpeningsPuzzlesOpeningResponse

/**
 * `preparing`: the index is being built in the background after startup, so the sizes are not yet
 * the current ones (docs/specs/platform-upgrade.md, Phase 4, Startup). `low` is inclusive and
 * `high` exclusive.
 */
export type OpeningsPuzzleOverview = OpeningsPuzzlesOverviewResponse

export type OpeningsPuzzleVariationDetail = VariationDetailResponse

/** `position` is the started Puzzle's place in its package, from 1. */
export type OpeningsPuzzleStep = OpeningsPuzzlesNextResponse

/** An opening of the owner's cards, and the whole opening (its own key) or one of its variations. */
export type OpeningsPuzzleLine = { opening: string; variation: string }

const BASE = '/api/training/openings-puzzles'

/** A variation key as the server writes it: a Lichess opening tag. */
export function isVariationKey(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value)
}

export async function loadOpeningsPuzzles(signal?: AbortSignal): Promise<OpeningsPuzzleOverview> {
  return read<OpeningsPuzzleOverview>(BASE, signal)
}

export async function loadOpeningsPuzzleVariation(
  line: OpeningsPuzzleLine, signal?: AbortSignal,
): Promise<OpeningsPuzzleVariationDetail> {
  return read<OpeningsPuzzleVariationDetail>(`${BASE}/${path(line)}`, signal)
}

export async function nextOpeningsPuzzle(line: OpeningsPuzzleLine, phase: OpeningsPuzzlePhase): Promise<OpeningsPuzzleStep> {
  const response = await send(`${BASE}/${path(line)}/${checkedPhase(phase)}/attempts`)
  return await response.json() as OpeningsPuzzleStep
}

export async function restartOpeningsPuzzlePackage(line: OpeningsPuzzleLine, phase: OpeningsPuzzlePhase): Promise<void> {
  await send(`${BASE}/${path(line)}/${checkedPhase(phase)}/restart`)
}

function path({ opening, variation }: OpeningsPuzzleLine) {
  if (!isVariationKey(opening) || !isVariationKey(variation)) throw unavailable()
  return `${encodeURIComponent(opening)}/${encodeURIComponent(variation)}`
}

function checkedPhase(phase: OpeningsPuzzlePhase) {
  if (!OPENINGS_PUZZLE_PHASES.includes(phase)) throw unavailable()
  return phase
}

function unavailable() {
  return new PuzzleRequestError('unavailable')
}
