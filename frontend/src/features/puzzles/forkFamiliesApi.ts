import type {
  FamiliesResponse,
  FamilyResponse,
  PatternFamilyNextResponse,
  PatternFamilyPackageResponse,
  PatternFamilyProgressResponse,
} from '../../shared/api/apiTypes'
import { isOneOf } from '../../shared/api/jsonChecks'
import { PuzzleRequestError, read, send, type PuzzleAttempt } from './puzzles'

/**
 * The Fork families client (docs/specs/pattern-families.md, Stage 9B): one family per forking
 * piece, each with a package per rating band. Requests go through the Puzzle client, so a lost
 * session and a finished package (`ladder_complete`) are reported the same way.
 */

export const FORK_FAMILY_KEYS = ['knight', 'queen', 'rook', 'bishop', 'pawn', 'king'] as const
export type ForkFamilyKey = (typeof FORK_FAMILY_KEYS)[number]

/** A band as "low-high". The bands follow the library's rating range, so the server decides which exist. */
export type ForkBandKey = string

/** Where the account stopped in a package: the last puzzle's position in it, and its rating. */
export type ForkPlace = PatternFamilyProgressResponse

/** `low` is inclusive and `high` exclusive; `place` is null until the package is started. */
export type ForkPackage = { key: ForkBandKey; low: number; high: number; puzzles: number; place: ForkPlace | null }

export type ForkFamily = { key: ForkFamilyKey; puzzles: number; packages: ForkPackage[] }

export type ForkStep = { attempt: PuzzleAttempt; place: ForkPlace }

const BASE = '/api/training/puzzles/families/fork'

export function isForkFamilyKey(value: unknown): value is ForkFamilyKey {
  return isOneOf(value, FORK_FAMILY_KEYS)
}

export function isForkBandKey(value: unknown): value is ForkBandKey {
  if (typeof value !== 'string' || !/^[1-9][0-9]{2,3}-[1-9][0-9]{2,3}$/.test(value)) return false
  const { low, high } = forkBandRange(value)
  return low % 100 === 0 && high % 100 === 0 && low < high && high - low <= 200
}

/** A band's ratings: `low` inclusive and `high` exclusive, read from its key. */
export function forkBandRange(key: ForkBandKey): { low: number; high: number } {
  const [low, high] = key.split('-').map(Number)
  return { low, high }
}

/** Every family, largest first, as the server orders them. */
export async function loadForkFamilies(signal?: AbortSignal): Promise<ForkFamily[]> {
  const value = await read<FamiliesResponse>(BASE, signal)
  return value.families.map((family) => ({
    key: checkedFamily(family.key),
    puzzles: family.puzzles,
    packages: family.packages.map(forkPackage),
  }))
}

/** One family with the account's place in each of its packages. */
export async function loadForkFamily(family: ForkFamilyKey, signal?: AbortSignal): Promise<ForkFamily> {
  const value = await read<FamilyResponse>(`${BASE}/${checkedFamily(family)}`, signal)
  const packages = value.packages.map(forkPackage)
  return { key: family, puzzles: packages.reduce((sum, entry) => sum + entry.puzzles, 0), packages }
}

export async function nextForkPuzzle(family: ForkFamilyKey, band: ForkBandKey): Promise<ForkStep> {
  const response = await send(`${BASE}/${checkedFamily(family)}/${checkedBand(band)}/attempts`)
  const value = await response.json() as PatternFamilyNextResponse
  return { attempt: value.attempt, place: value.progress }
}

export async function restartForkPackage(family: ForkFamilyKey, band: ForkBandKey): Promise<void> {
  await send(`${BASE}/${checkedFamily(family)}/${checkedBand(band)}/restart`)
}

/** A family key the page knows; the server's keys are text. */
function checkedFamily(family: string): ForkFamilyKey {
  if (!isForkFamilyKey(family)) throw unavailable()
  return family
}

function checkedBand(band: ForkBandKey) {
  if (!isForkBandKey(band)) throw unavailable()
  return band
}

/** The server's package, with the account's place under the name the page uses. */
function forkPackage(value: PatternFamilyPackageResponse): ForkPackage {
  return { key: value.key, low: value.low, high: value.high, puzzles: value.puzzles, place: value.progress }
}

function unavailable() {
  return new PuzzleRequestError('unavailable')
}
