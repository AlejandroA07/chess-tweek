import { isCount as isWholeNumber, isOneOf, isRecord } from '../../shared/api/jsonChecks'
import { parseAttempt, PuzzleRequestError, read, send, type PuzzleAttempt } from './puzzles'

/**
 * The Fork families client (docs/specs/pattern-families.md, Stage 9B): one family per forking
 * piece, each with a package per rating band. Requests go through the Puzzle client, so a lost
 * session and a finished package (`ladder_complete`) are reported the same way.
 */

export const FORK_FAMILY_KEYS = ['knight', 'queen', 'rook', 'bishop', 'pawn', 'king'] as const
export type ForkFamilyKey = (typeof FORK_FAMILY_KEYS)[number]

export const FORK_BAND_KEYS = ['1500-1700', '1700-1900', '1900-2100', '2100-2300'] as const
export type ForkBandKey = (typeof FORK_BAND_KEYS)[number]

/** Where the account stopped in a package: the last puzzle's position in it, and its rating. */
export type ForkPlace = { presented: number; lastRating: number }

/** `low` is inclusive and `high` exclusive; `place` is null until the package is started. */
export type ForkPackage = { key: ForkBandKey; low: number; high: number; puzzles: number; place: ForkPlace | null }

export type ForkFamily = { key: ForkFamilyKey; puzzles: number; packages: ForkPackage[] }

export type ForkStep = { attempt: PuzzleAttempt; place: ForkPlace }

const BASE = '/api/training/puzzles/families/fork'
const MAX_COUNT = 100_000_000

export function isForkFamilyKey(value: unknown): value is ForkFamilyKey {
  return isOneOf(value, FORK_FAMILY_KEYS)
}

export function isForkBandKey(value: unknown): value is ForkBandKey {
  return isOneOf(value, FORK_BAND_KEYS)
}

/** A band's ratings: `low` inclusive and `high` exclusive, read from its key. */
export function forkBandRange(key: ForkBandKey): { low: number; high: number } {
  const [low, high] = key.split('-').map(Number)
  return { low, high }
}

/** Every family, largest first, as the server orders them. */
export async function loadForkFamilies(signal?: AbortSignal): Promise<ForkFamily[]> {
  const value = await read(BASE, signal)
  if (!isRecord(value) || value.motif !== 'fork' || !Array.isArray(value.families) ||
      value.families.length > FORK_FAMILY_KEYS.length) throw unavailable()
  return value.families.map(parseFamily)
}

/** One family with the account's place in each of its packages. */
export async function loadForkFamily(family: ForkFamilyKey, signal?: AbortSignal): Promise<ForkFamily> {
  const value = await read(`${BASE}/${checkedFamily(family)}`, signal)
  if (!isRecord(value) || value.motif !== 'fork' || value.key !== family) throw unavailable()
  const packages = parsePackages(value.packages)
  return { key: family, puzzles: packages.reduce((sum, entry) => sum + entry.puzzles, 0), packages }
}

export async function nextForkPuzzle(family: ForkFamilyKey, band: ForkBandKey): Promise<ForkStep> {
  const response = await send(`${BASE}/${checkedFamily(family)}/${checkedBand(band)}/attempts`)
  const value: unknown = await response.json()
  if (!isRecord(value)) throw unavailable()
  const place = parsePlace(value.progress)
  if (place === null) throw unavailable()
  return { attempt: parseAttempt(value.attempt), place }
}

export async function restartForkPackage(family: ForkFamilyKey, band: ForkBandKey): Promise<void> {
  await send(`${BASE}/${checkedFamily(family)}/${checkedBand(band)}/restart`)
}

function checkedFamily(family: ForkFamilyKey) {
  if (!isForkFamilyKey(family)) throw unavailable()
  return family
}

function checkedBand(band: ForkBandKey) {
  if (!isForkBandKey(band)) throw unavailable()
  return band
}

function parseFamily(value: unknown): ForkFamily {
  if (!isRecord(value) || !isForkFamilyKey(value.key) || !isCount(value.puzzles)) throw unavailable()
  return { key: value.key, puzzles: value.puzzles, packages: parsePackages(value.packages) }
}

/** The shown packages in band order, each band at most once. */
function parsePackages(value: unknown): ForkPackage[] {
  if (!Array.isArray(value) || value.length > FORK_BAND_KEYS.length) throw unavailable()
  const packages = value.map(parsePackage)
  const order = packages.map((entry) => FORK_BAND_KEYS.indexOf(entry.key))
  if (order.some((index, position) => position > 0 && index <= order[position - 1])) throw unavailable()
  return packages
}

function parsePackage(value: unknown): ForkPackage {
  if (!isRecord(value) || !isForkBandKey(value.key) || !isCount(value.puzzles) || value.puzzles < 1) throw unavailable()
  const { low, high } = forkBandRange(value.key)
  if (value.low !== low || value.high !== high) throw unavailable()
  const started = value.progress !== null && value.progress !== undefined
  const place = started ? parsePlace(value.progress) : null
  if (started && place === null) throw unavailable()
  return { key: value.key, low, high, puzzles: value.puzzles, place }
}

function parsePlace(value: unknown): ForkPlace | null {
  if (!isRecord(value) || !isCount(value.presented) || value.presented < 1 ||
      !isCount(value.lastRating) || value.lastRating > 4000) return null
  return { presented: value.presented, lastRating: value.lastRating }
}

function isCount(value: unknown): value is number {
  return isWholeNumber(value) && value <= MAX_COUNT
}

function unavailable() {
  return new PuzzleRequestError('unavailable')
}
