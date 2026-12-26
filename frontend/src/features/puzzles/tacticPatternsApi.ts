import type {
  FamiliesResponse,
  FamilyGroupsResponse,
  FamilyResponse,
  FamilySummaryResponse,
  PatternFamilyNextResponse,
  PatternFamilyPackageResponse,
  PatternFamilyProgressResponse,
} from '../../shared/api/apiTypes'
import { isOneOf } from '../../shared/api/jsonChecks'
import { PuzzleRequestError, read, send, type PuzzleAttempt } from './puzzles'

/**
 * The Tactic patterns client (docs/specs/pattern-families.md): the families of each motif (forks by
 * the forking piece, pins by the pinning piece and what the pin does, skewers by the skewering piece and what it
 * goes through, discovered attacks by the piece behind and whether it gives check), each with a
 * package per rating band. Requests go through the Puzzle client, so a lost session and a finished package
 * (`ladder_complete`) are reported the same way.
 */

const FORK_FAMILY_KEYS = ['knight', 'queen', 'rook', 'bishop', 'pawn', 'king'] as const
const PIN_FAMILY_KEYS = [
  'rook-wins', 'rook-holds', 'queen-wins', 'queen-holds', 'bishop-wins', 'bishop-holds',
] as const
const SKEWER_FAMILY_KEYS = [
  'rook-king', 'rook-piece', 'queen-king', 'queen-piece', 'bishop-king', 'bishop-piece',
] as const
const DISCOVERED_FAMILY_KEYS = [
  'queen-attack', 'queen-check', 'rook-attack', 'rook-check', 'bishop-attack', 'bishop-check',
] as const
/** A key names one family across every motif, so an address needs no motif. */
export type TacticFamilyKey = (typeof FORK_FAMILY_KEYS)[number] | (typeof PIN_FAMILY_KEYS)[number]
  | (typeof SKEWER_FAMILY_KEYS)[number] | (typeof DISCOVERED_FAMILY_KEYS)[number]

/** The motifs with families, in the order the page shows them. */
const MOTIFS = ['fork', 'pin', 'skewer', 'discoveredAttack'] as const
export type TacticMotif = (typeof MOTIFS)[number]

/** Each motif's heading on the page, and one of its puzzles in the player's "Next fork". */
export const TACTIC_MOTIFS: Record<TacticMotif, { title: string; one: string }> = {
  fork: { title: 'Forks', one: 'fork' },
  pin: { title: 'Pins', one: 'pin' },
  skewer: { title: 'Skewers', one: 'skewer' },
  discoveredAttack: { title: 'Discovered attacks', one: 'discovered attack' },
}

/** A band as "low-high". The bands follow the library's rating range, so the server decides which exist. */
export type TacticBandKey = string

/** Where the account stopped in a package: the last puzzle's position in it, and its rating. */
export type TacticPlace = PatternFamilyProgressResponse

/** `low` is inclusive and `high` exclusive; `place` is null until the package is started. */
export type TacticPackage = { key: TacticBandKey; low: number; high: number; puzzles: number; place: TacticPlace | null }

export type TacticFamily = { key: TacticFamilyKey; puzzles: number; packages: TacticPackage[] }

/** A group inside a family, by target (`n-kq`) or by exact moves (`qxc.kx_n-kq`); see `tacticGroups.ts`. */
export type TacticGroupKey = string

/** What a package belongs to: a family, or one group inside it. */
export type TacticSet = { family: TacticFamilyKey; group?: TacticGroupKey }

/** A family or group with the account's places, and how many groups it holds (none in a group). */
export type TacticSetPackages = { packages: TacticPackage[]; targetGroups: number; exactGroups: number }

/** One group with its packages, without the places. */
export type TacticGroup = { key: TacticGroupKey; puzzles: number; packages: TacticPackage[] }

/** A family's groups by target and by exact moves, largest first. */
export type TacticGroups = { targets: TacticGroup[]; exact: TacticGroup[] }

/** One motif's families, largest first. */
export type TacticMotifFamilies = { motif: TacticMotif; families: TacticFamily[] }

export type TacticStep = { attempt: PuzzleAttempt; place: TacticPlace }

const BASE = '/api/training/puzzles/families'

export function isTacticFamilyKey(value: unknown): value is TacticFamilyKey {
  return isOneOf(value, FORK_FAMILY_KEYS) || isOneOf(value, PIN_FAMILY_KEYS)
    || isOneOf(value, SKEWER_FAMILY_KEYS) || isOneOf(value, DISCOVERED_FAMILY_KEYS)
}

export function motifOf(family: TacticFamilyKey): TacticMotif {
  if (isOneOf(family, FORK_FAMILY_KEYS)) return 'fork'
  if (isOneOf(family, PIN_FAMILY_KEYS)) return 'pin'
  return isOneOf(family, SKEWER_FAMILY_KEYS) ? 'skewer' : 'discoveredAttack'
}

/** Whether a text has the form of a group's key; the server decides which groups exist. */
export function isTacticGroupKey(value: unknown): value is TacticGroupKey {
  return typeof value === 'string' && /^[a-z.=_-]{3,400}$/.test(value)
}

export function isTacticBandKey(value: unknown): value is TacticBandKey {
  if (typeof value !== 'string' || !/^[1-9][0-9]{2,3}-[1-9][0-9]{2,3}$/.test(value)) return false
  const { low, high } = tacticBandRange(value)
  return low % 50 === 0 && high % 50 === 0 && low < high && high - low <= 200
}

/** A band's ratings: `low` inclusive and `high` exclusive, read from its key. */
export function tacticBandRange(key: TacticBandKey): { low: number; high: number } {
  const [low, high] = key.split('-').map(Number)
  return { low, high }
}

/** Every motif that has families, each with its families as the server orders them. */
export async function loadTacticPatterns(signal?: AbortSignal): Promise<TacticMotifFamilies[]> {
  const motifs = await Promise.all(MOTIFS.map(async (motif) => ({ motif, families: await loadMotif(motif, signal) })))
  return motifs.filter(({ families }) => families.length > 0)
}

async function loadMotif(motif: TacticMotif, signal?: AbortSignal): Promise<TacticFamily[]> {
  const value = await read<FamiliesResponse>(`${BASE}/${motif}`, signal)
  return value.families.map((family) => ({
    key: checkedFamily(family.key),
    puzzles: family.puzzles,
    packages: family.packages.map(tacticPackage),
  }))
}

/** One family or group with the account's place in each of its packages. */
export async function loadTacticSet(set: TacticSet, signal?: AbortSignal): Promise<TacticSetPackages> {
  const value = await read<FamilyResponse>(setPath(set), signal)
  return { packages: value.packages.map(tacticPackage), targetGroups: value.targetGroups, exactGroups: value.exactGroups }
}

/** The groups inside one family. */
export async function loadTacticGroups(family: TacticFamilyKey, signal?: AbortSignal): Promise<TacticGroups> {
  const value = await read<FamilyGroupsResponse>(`${setPath({ family })}/groups`, signal)
  return { targets: value.targets.map(tacticGroup), exact: value.exact.map(tacticGroup) }
}

function tacticGroup(value: FamilySummaryResponse): TacticGroup {
  return { key: value.key, puzzles: value.puzzles, packages: value.packages.map(tacticPackage) }
}

export async function nextTacticPuzzle(set: TacticSet, band: TacticBandKey): Promise<TacticStep> {
  const response = await send(`${setPath(set)}/${checkedBand(band)}/attempts`)
  const value = await response.json() as PatternFamilyNextResponse
  return { attempt: value.attempt, place: value.progress }
}

export async function restartTacticPackage(set: TacticSet, band: TacticBandKey): Promise<void> {
  await send(`${setPath(set)}/${checkedBand(band)}/restart`)
}

/** The address of a family or group; the server takes a group's key in place of its family's. */
function setPath({ family, group }: TacticSet) {
  const motif = `${BASE}/${motifOf(checkedFamily(family))}`
  if (group === undefined) return `${motif}/${family}`
  if (!isTacticGroupKey(group)) throw unavailable()
  return `${motif}/${encodeURIComponent(group)}`
}

/** A family key the page knows; the server's keys are text. */
function checkedFamily(family: string): TacticFamilyKey {
  if (!isTacticFamilyKey(family)) throw unavailable()
  return family
}

function checkedBand(band: TacticBandKey) {
  if (!isTacticBandKey(band)) throw unavailable()
  return band
}

/** The server's package, with the account's place under the name the page uses. */
function tacticPackage(value: PatternFamilyPackageResponse): TacticPackage {
  return { key: value.key, low: value.low, high: value.high, puzzles: value.puzzles, place: value.progress }
}

function unavailable() {
  return new PuzzleRequestError('unavailable')
}
