import type {
  FamilyGroupsResponse,
  FamilyResponse,
  FamilySummaryResponse,
  MotifsResponse,
  PatternFamilyNextResponse,
  PatternFamilyPackageResponse,
  PatternFamilyProgressResponse,
} from '../../shared/api/apiTypes'
import { isOneOf } from '../../shared/api/jsonChecks'
import { PuzzleRequestError, read, send, type PuzzleAttempt } from './puzzles'

/**
 * The Tactic patterns client (docs/specs/pattern-families.md): the families of each motif (forks by
 * the forking piece, pins by the pinning piece and what the pin does, skewers by the skewering piece and what it
 * goes through, discovered attacks by the piece behind and whether it gives check, and each other motif, advanced theme and named mate), each with a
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
/** The other motifs (decision 16): each family with its Lichess theme, which is its motif on the server. */
const MOTIF_THEMES = {
  'advanced-pawn': 'advancedPawn',
  'attacking-f-pawn': 'attackingF2F7',
  'capturing-defender': 'capturingDefender',
  'double-check': 'doubleCheck',
  'exposed-king': 'exposedKing',
  'hanging-piece': 'hangingPiece',
  'kingside-attack': 'kingsideAttack',
  'queenside-attack': 'queensideAttack',
  sacrifice: 'sacrifice',
  'trapped-piece': 'trappedPiece',
} as const
/** The advanced themes (decision 17), in the same form. */
const ADVANCED_THEMES = {
  attraction: 'attraction',
  clearance: 'clearance',
  'collinear-move': 'collinearMove',
  'defensive-move': 'defensiveMove',
  deflection: 'deflection',
  'discovered-check': 'discoveredCheck',
  interference: 'interference',
  intermezzo: 'intermezzo',
  'quiet-move': 'quietMove',
  'x-ray-attack': 'xRayAttack',
  zugzwang: 'zugzwang',
} as const
/** The named mates (decision 15): each family with its Lichess theme, which is its motif on the server. */
const MATE_THEMES = {
  'anastasia-mate': 'anastasiaMate',
  'arabian-mate': 'arabianMate',
  'back-rank-mate': 'backRankMate',
  'balestra-mate': 'balestraMate',
  'blind-swine-mate': 'blindSwineMate',
  'boden-mate': 'bodenMate',
  'corner-mate': 'cornerMate',
  'double-bishop-mate': 'doubleBishopMate',
  'dovetail-mate': 'dovetailMate',
  'epaulette-mate': 'epauletteMate',
  'hook-mate': 'hookMate',
  'kill-box-mate': 'killBoxMate',
  'morphys-mate': 'morphysMate',
  'opera-mate': 'operaMate',
  'pillsburys-mate': 'pillsburysMate',
  'smothered-mate': 'smotheredMate',
  'swallowstail-mate': 'swallowstailMate',
  'triangle-mate': 'triangleMate',
  'vukovic-mate': 'vukovicMate',
} as const
/** Every family that is a whole Lichess theme. */
const THEMES = { ...MOTIF_THEMES, ...ADVANCED_THEMES, ...MATE_THEMES }
export type TacticThemeKey = keyof typeof THEMES
/** A key names one family across every motif, so an address needs no motif. */
export type TacticFamilyKey = (typeof FORK_FAMILY_KEYS)[number] | (typeof PIN_FAMILY_KEYS)[number]
  | (typeof SKEWER_FAMILY_KEYS)[number] | (typeof DISCOVERED_FAMILY_KEYS)[number] | TacticThemeKey

/** The page's sections, in its order: a motif each, then the other motifs, the advanced themes and the named mates. */
const SECTIONS = ['fork', 'pin', 'skewer', 'discoveredAttack', 'motif', 'advanced', 'mate'] as const
export type TacticSectionKey = (typeof SECTIONS)[number]

/** Each section's heading on the page, and one of its puzzles in the player's "Next fork". */
export const TACTIC_SECTIONS: Record<TacticSectionKey, { title: string; one: string }> = {
  fork: { title: 'Forks', one: 'fork' },
  pin: { title: 'Pins', one: 'pin' },
  skewer: { title: 'Skewers', one: 'skewer' },
  discoveredAttack: { title: 'Discovered attacks', one: 'discovered attack' },
  motif: { title: 'Other motifs', one: 'puzzle' },
  advanced: { title: 'Advanced themes', one: 'puzzle' },
  mate: { title: 'Named mates', one: 'mate' },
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

/** One section's families, largest first. */
export type TacticSection = { section: TacticSectionKey; families: TacticFamily[] }

export type TacticStep = { attempt: PuzzleAttempt; place: TacticPlace }

const BASE = '/api/training/puzzles/families'

export function isTacticFamilyKey(value: unknown): value is TacticFamilyKey {
  return isOneOf(value, FORK_FAMILY_KEYS) || isOneOf(value, PIN_FAMILY_KEYS)
    || isOneOf(value, SKEWER_FAMILY_KEYS) || isOneOf(value, DISCOVERED_FAMILY_KEYS) || isTacticThemeKey(value)
}

export function isTacticThemeKey(value: unknown): value is TacticThemeKey {
  return typeof value === 'string' && Object.hasOwn(THEMES, value)
}

/** The Lichess theme that a family is. */
export function familyTheme(family: TacticThemeKey) {
  return THEMES[family]
}

export function sectionOf(family: TacticFamilyKey): TacticSectionKey {
  if (Object.hasOwn(MOTIF_THEMES, family)) return 'motif'
  if (Object.hasOwn(ADVANCED_THEMES, family)) return 'advanced'
  if (isTacticThemeKey(family)) return 'mate'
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

/** Every section that has families, each with its families largest first. */
export async function loadTacticPatterns(signal?: AbortSignal): Promise<TacticSection[]> {
  const value = await read<MotifsResponse>(BASE, signal)
  const families = value.motifs.flatMap((motif) => motif.families.map((family): TacticFamily => ({
    key: checkedFamily(family.key),
    puzzles: family.puzzles,
    packages: family.packages.map(tacticPackage),
  }))).sort((a, b) => b.puzzles - a.puzzles)
  return SECTIONS.map((section) => ({ section, families: families.filter(({ key }) => sectionOf(key) === section) }))
    .filter((entry) => entry.families.length > 0)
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

/** The family's motif on the server: a section's, or the theme that the family is. */
function motifOf(family: TacticFamilyKey) {
  return isTacticThemeKey(family) ? familyTheme(family) : sectionOf(family)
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
