import { SERVER_ERROR } from './trainingErrorCodes'
import { TrainingRequestError } from './trainingRequestError'

export type RepertoireColor = 'white' | 'black'

export type RepertoireSummary = {
  id: number
  name: string
  color: RepertoireColor
  /** The moves from the standard start to the repertoire's start, in SAN. */
  startMoves: string[]
  moveCount: number
  coverageTarget: number
  updatedAt: string
}

/** A prepared move; `ownerMove` when the repertoire's colour plays it. */
export type RepertoireMove = { from: string; uci: string; san: string; to: string; ownerMove: boolean }

export type Repertoire = {
  repertoire: RepertoireSummary
  startFen: string
  startUci: string[]
  moves: RepertoireMove[]
}

export type RepertoireList = { repertoires: RepertoireSummary[]; limit: number }

export type ImportResult = {
  detail: Repertoire
  games: number
  added: number
  alreadyThere: number
  skippedAlternatives: number
  notesAdded: number
  notesKept: number
  illegalLines: number
  truncated: boolean
}

export type Gap = {
  kind: 'own_move' | 'reply'
  /** The moves (UCI) from the repertoire's start to the gap's position. */
  path: string[]
  fen: string
  uci: string | null
  san: string | null
  games: number
}

export type Coverage = {
  target: number
  startGames: number
  coveredPercent: number
  stop: 'complete' | 'rate_limited' | 'unavailable' | 'unfinished'
  retryAfterSeconds: number | null
  checkedPositions: number
  gaps: Gap[]
}

export class RepertoireRequestError extends TrainingRequestError<
  | 'not_connected'
  | 'session_unavailable'
  | 'unavailable'
  | 'invalid'
  | 'not_found'
  | 'name_taken'
  | 'too_many'
  | 'too_many_moves'
  | 'not_in_repertoire'
  | 'already_prepared'
  | 'illegal_move'
  | 'unreadable_pgn'
> {}

export const NAME_MAX_LENGTH = 80
export const MAX_TARGET = 100_000_000
export const PGN_MAX_LENGTH = 1_000_000
/** The Lichess games coverage counts, as the server asks for them. */
export const COVERAGE_SPEEDS = ['rapid'] as const
export const COVERAGE_RATINGS = [1600, 1800] as const

const base = '/api/repertoires'

export async function loadRepertoires(signal?: AbortSignal): Promise<RepertoireList> {
  const body = await read(base, signal)
  if (!isRecord(body) || !Array.isArray(body.repertoires) || body.repertoires.length > 500 || !isCount(body.limit)) {
    throw invalid()
  }
  return { repertoires: body.repertoires.map(parseSummary), limit: body.limit }
}

export async function loadRepertoire(id: number, signal?: AbortSignal): Promise<Repertoire> {
  return parseRepertoire(await read(`${base}/${id}`, signal))
}

export async function createRepertoire(name: string, color: RepertoireColor, startMoves: string[]): Promise<Repertoire> {
  return parseRepertoire(await send('POST', base, { name, color, startMoves }))
}

export async function updateRepertoire(id: number, name: string, coverageTarget: number): Promise<Repertoire> {
  return parseRepertoire(await send('PUT', `${base}/${id}`, { name, coverageTarget }))
}

export async function deleteRepertoire(id: number): Promise<void> {
  await send('DELETE', `${base}/${id}`)
}

export async function addMove(id: number, fen: string, uci: string): Promise<Repertoire> {
  return parseRepertoire(await send('POST', `${base}/${id}/moves`, { fen, uci }))
}

export async function removeMove(id: number, fen: string, uci: string): Promise<Repertoire> {
  return parseRepertoire(await send('DELETE', `${base}/${id}/moves?${new URLSearchParams({ fen, uci })}`))
}

export async function importPgn(id: number, pgn: string): Promise<ImportResult> {
  const body = await send('POST', `${base}/${id}/import`, { pgn })
  if (
    !isRecord(body) || !isCount(body.games) || !isCount(body.added) || !isCount(body.alreadyThere) ||
    !isCount(body.skippedAlternatives) || !isCount(body.notesAdded) || !isCount(body.notesKept) ||
    !isCount(body.illegalLines) || typeof body.truncated !== 'boolean'
  ) {
    throw invalid()
  }
  return {
    detail: parseRepertoire(body.detail),
    games: body.games,
    added: body.added,
    alreadyThere: body.alreadyThere,
    skippedAlternatives: body.skippedAlternatives,
    notesAdded: body.notesAdded,
    notesKept: body.notesKept,
    illegalLines: body.illegalLines,
    truncated: body.truncated,
  }
}

export function exportHref(id: number) {
  return `${base}/${id}/export`
}

export async function loadCoverage(id: number, signal?: AbortSignal): Promise<Coverage> {
  const body = await read(`${base}/${id}/coverage`, signal)
  if (
    !isRecord(body) || !isCount(body.target) || !isCount(body.startGames) || !isCount(body.coveredPercent) ||
    body.coveredPercent > 100 || !isOneOf(body.stop, ['complete', 'rate_limited', 'unavailable', 'unfinished'] as const) ||
    !(body.retryAfterSeconds === null || isCount(body.retryAfterSeconds)) || !isCount(body.checkedPositions) ||
    !Array.isArray(body.gaps) || body.gaps.length > 5000
  ) {
    throw invalid()
  }
  return {
    target: body.target,
    startGames: body.startGames,
    coveredPercent: body.coveredPercent,
    stop: body.stop,
    retryAfterSeconds: body.retryAfterSeconds,
    checkedPositions: body.checkedPositions,
    gaps: body.gaps.map(parseGap),
  }
}

/** The position part of a FEN that identifies a position: pieces, side to move, castling, en passant. */
export function positionKey(fen: string) {
  return fen.split(' ').slice(0, 4).join(' ')
}

/** The move number and side of a FEN, for move labels. */
export function moveNumber(fen: string) {
  const fields = fen.split(' ')
  return { number: Number(fields[5]) || 1, white: fields[1] === 'w' }
}

/** "3. Nf3" for White, "3… Nf6" for Black. */
export function moveText(fen: string, san: string) {
  const { number, white } = moveNumber(fen)
  return white ? `${number}. ${san}` : `${number}… ${san}`
}

export type RepertoireRoute =
  | { kind: 'list'; start: string[] }
  | { kind: 'builder'; id: number; moves: string[] }

export const REPERTOIRES = '#/openings/repertoires'

export function repertoireHref(id: number, moves: readonly string[] = []) {
  return `${REPERTOIRES}/${id}${moves.length > 0 ? `/line/${moves.join(',')}` : ''}`
}

/** The page for a new repertoire that starts after these moves from the standard start. */
export function newRepertoireHref(start: readonly string[]) {
  return start.length === 0 ? REPERTOIRES : `${REPERTOIRES}/new/line/${start.join(',')}`
}

/** Parses `#/openings/repertoires[/new/line/…|/{id}[/line/…]]`; null for any other hash. */
export function parseRepertoireRoute(hash: string): RepertoireRoute | null {
  if (hash === REPERTOIRES) return { kind: 'list', start: [] }
  const created = /^#\/openings\/repertoires\/new\/line\/([a-h1-8qrbn,]+)$/.exec(hash)
  if (created !== null) {
    const start = created[1].split(',')
    return start.length <= 40 && start.every((move) => UCI.test(move)) ? { kind: 'list', start } : null
  }
  const match = /^#\/openings\/repertoires\/([1-9][0-9]{0,15})(?:\/line\/([a-h1-8qrbn,]+))?$/.exec(hash)
  if (match === null) return null
  const moves = match[2] === undefined ? [] : match[2].split(',')
  if (moves.length > 200 || moves.some((move) => !UCI.test(move))) return null
  return { kind: 'builder', id: Number(match[1]), moves }
}

async function read(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal })
  await requireResponse(response)
  return response.json()
}

async function send(method: 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  await requireResponse(response)
  return response.status === 204 ? null : response.json()
}

const ERRORS: Record<string, RepertoireRequestError['code']> = {
  [SERVER_ERROR.repertoireNotFound]: 'not_found',
  [SERVER_ERROR.repertoireNameTaken]: 'name_taken',
  [SERVER_ERROR.tooManyRepertoires]: 'too_many',
  [SERVER_ERROR.tooManyRepertoireMoves]: 'too_many_moves',
  [SERVER_ERROR.notInRepertoire]: 'not_in_repertoire',
  [SERVER_ERROR.moveAlreadyPrepared]: 'already_prepared',
  [SERVER_ERROR.illegalMove]: 'illegal_move',
  [SERVER_ERROR.unreadablePgn]: 'unreadable_pgn',
}

async function requireResponse(response: Response) {
  if (response.ok) return
  if (response.status === 401) throw new RepertoireRequestError('not_connected')
  let code: unknown = null
  try {
    const body: unknown = await response.json()
    code = isRecord(body) ? body.error : null
  } catch {
    code = null
  }
  const known = typeof code === 'string' ? ERRORS[code] : undefined
  if (known !== undefined) throw new RepertoireRequestError(known)
  if (code === SERVER_ERROR.sessionUnavailable) throw new RepertoireRequestError('session_unavailable')
  if (response.status === 400) throw new RepertoireRequestError('invalid')
  throw new RepertoireRequestError('unavailable')
}

function invalid() {
  return new RepertoireRequestError('unavailable')
}

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/
const SAN = /^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?)[+#]?$/
const FEN = /^[1-8pnbrqkPNBRQK/]{15,71} [wb] (-|K?Q?k?q?) (-|[a-h][36]) \d{1,3} \d{1,4}$/

function parseSummary(value: unknown): RepertoireSummary {
  if (
    !isRecord(value) || !isCount(value.id) || !isText(value.name, NAME_MAX_LENGTH) ||
    !isOneOf(value.color, ['white', 'black'] as const) || !Array.isArray(value.startMoves) ||
    value.startMoves.length > 40 || !value.startMoves.every((move) => typeof move === 'string' && SAN.test(move)) ||
    !isCount(value.moveCount) || !isCount(value.coverageTarget) || typeof value.updatedAt !== 'string'
  ) {
    throw invalid()
  }
  return {
    id: value.id,
    name: value.name,
    color: value.color,
    startMoves: value.startMoves as string[],
    moveCount: value.moveCount,
    coverageTarget: value.coverageTarget,
    updatedAt: value.updatedAt,
  }
}

function parseMove(value: unknown): RepertoireMove {
  if (
    !isRecord(value) || !isFen(value.from) || !isUci(value.uci) || typeof value.san !== 'string' ||
    !SAN.test(value.san) || !isFen(value.to) || typeof value.ownerMove !== 'boolean'
  ) {
    throw invalid()
  }
  return { from: value.from, uci: value.uci, san: value.san, to: value.to, ownerMove: value.ownerMove }
}

export function parseRepertoire(value: unknown): Repertoire {
  if (
    !isRecord(value) || !isFen(value.startFen) || !Array.isArray(value.startUci) || value.startUci.length > 40 ||
    !value.startUci.every(isUci) || !Array.isArray(value.moves) || value.moves.length > 5000
  ) {
    throw invalid()
  }
  return {
    repertoire: parseSummary(value.repertoire),
    startFen: value.startFen,
    startUci: value.startUci as string[],
    moves: value.moves.map(parseMove),
  }
}

function parseGap(value: unknown): Gap {
  if (
    !isRecord(value) || !isOneOf(value.kind, ['own_move', 'reply'] as const) || !Array.isArray(value.path) ||
    value.path.length > 400 || !value.path.every(isUci) || !isFen(value.fen) || !isCount(value.games) ||
    !(value.uci === null || isUci(value.uci)) ||
    !(value.san === null || (typeof value.san === 'string' && SAN.test(value.san)))
  ) {
    throw invalid()
  }
  return {
    kind: value.kind,
    path: value.path as string[],
    fen: value.fen,
    uci: value.uci,
    san: value.san,
    games: value.games,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maximum
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isUci(value: unknown): value is string {
  return typeof value === 'string' && UCI.test(value)
}

function isFen(value: unknown): value is string {
  return typeof value === 'string' && FEN.test(value)
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
}
