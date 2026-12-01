import { isGameRef, type GameRef } from './gameRef'
import { parseJudgedMove, type JudgedMove } from './reviewData'

/** The client for `/api/explorer`. Every response is parsed strictly. */

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
export const NOTE_LIMIT = 4000

export type Database = 'masters' | 'lichess' | 'mine'
export type Speed = 'ultraBullet' | 'bullet' | 'blitz' | 'rapid' | 'classical' | 'correspondence'
export const SPEEDS: readonly Speed[] = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence']
export const SPEED_LABELS: Record<Speed, string> = {
  ultraBullet: 'UltraBullet', bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid',
  classical: 'Classical', correspondence: 'Correspondence',
}
/** The Lichess explorer's rating groups; each runs from its value to the next one. */
export const RATING_GROUPS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500] as const
export type RatingGroup = (typeof RATING_GROUPS)[number]

export type Results = { white: number; draws: number; black: number }
export type Opening = { eco: string; name: string }
export type ExplorerMove = {
  uci: string
  san: string
  averageRating: number | null
  results: Results
}
export type Player = { name: string; rating: number | null; title: string | null }
export type TopGame = {
  id: string
  uci: string
  white: Player
  black: Player
  winner: 'white' | 'black' | null
  year: number | null
}
export type LichessStatistics = {
  opening: Opening | null
  results: Results
  moves: ExplorerMove[]
  topGames: TopGame[]
  fetchedAt: string
  stale: boolean
}
export type RecentGame = {
  game: GameRef
  playedAt: string
  ownerColor: 'white' | 'black'
  ownerResult: 'win' | 'draw' | 'loss'
  opponentName: string
  opponentRating: number | null
  speed: Speed
  nextSan: string | null
}
export type MyGamesStatistics = { results: Results; moves: ExplorerMove[]; recentGames: RecentGame[] }

export type LineStep = { uci: string; san: string; fen: string }
export type Line = { start: string; moves: LineStep[]; fen: string }

export type StarterNote = { opening: string; title: string; moves: string[]; text: string }
export type Note = {
  source: 'starter' | 'owner'
  opening: string | null
  title: string | null
  text: string
  starter: StarterNote | null
  updatedAt: string | null
}
export type NoteEntry = {
  source: 'starter' | 'owner'
  opening: string | null
  title: string | null
  moves: string[]
  uciMoves: string[]
  fen: string
  excerpt: string
}

export type ExplorerFailure =
  | { kind: 'not_connected' }
  | { kind: 'session_unavailable' }
  | { kind: 'rate_limited'; retryAfterSeconds: number }
  | { kind: 'lichess_unavailable' }
  | { kind: 'invalid' }
  | { kind: 'unavailable' }

export class ExplorerRequestError extends Error {
  constructor(readonly failure: ExplorerFailure) {
    super(failure.kind)
  }
}

export type MyGamesFilter = { color: '' | 'white' | 'black'; speed: '' | Speed; source: '' | 'lichess' | 'chesscom' }

export async function fetchLine(from: string | null, moves: readonly string[], signal?: AbortSignal): Promise<Line> {
  const query = new URLSearchParams()
  if (from !== null) query.set('from', from)
  if (moves.length > 0) query.set('moves', moves.join(','))
  return parseLine(await read(`/api/explorer/line?${query}`, signal))
}

export async function fetchMasters(fen: string, signal?: AbortSignal): Promise<LichessStatistics> {
  return parseLichess(await read(`/api/explorer/masters?${new URLSearchParams({ fen })}`, signal))
}

export async function fetchLichess(
  fen: string, speeds: readonly Speed[], ratings: readonly RatingGroup[], signal?: AbortSignal,
): Promise<LichessStatistics> {
  const query = new URLSearchParams({ fen })
  if (speeds.length > 0) query.set('speeds', speeds.join(','))
  if (ratings.length > 0) query.set('ratings', ratings.join(','))
  return parseLichess(await read(`/api/explorer/lichess?${query}`, signal))
}

export async function fetchMyGames(fen: string, filter: MyGamesFilter, signal?: AbortSignal): Promise<MyGamesStatistics> {
  const query = new URLSearchParams({ fen })
  if (filter.color !== '') query.set('color', filter.color)
  if (filter.speed !== '') query.set('speed', filter.speed)
  if (filter.source !== '') query.set('source', filter.source)
  return parseMyGames(await read(`/api/explorer/my-games?${query}`, signal))
}

export async function fetchNote(fen: string, signal?: AbortSignal): Promise<Note | null> {
  const body = await read(`/api/explorer/notes?${new URLSearchParams({ fen })}`, signal)
  if (!isRecord(body)) throw invalid()
  return body.note === null ? null : parseNote(body.note)
}

export async function saveNote(fen: string, text: string): Promise<void> {
  await write('PUT', '/api/explorer/notes', { fen, text })
}

export async function resetNote(fen: string): Promise<void> {
  await write('DELETE', `/api/explorer/notes?${new URLSearchParams({ fen })}`)
}

export async function fetchNoteIndex(signal?: AbortSignal): Promise<NoteEntry[]> {
  const body = await read('/api/explorer/notes/index', signal)
  if (!isRecord(body) || !Array.isArray(body.entries) || body.entries.length > 2000) throw invalid()
  return body.entries.map(parseEntry)
}

/** The share of games, rounded to whole percent, as text. */
export function percent(part: number, total: number): string {
  return total === 0 ? '0%' : `${Math.round((part / total) * 100)}%`
}

export function games(results: Results): number {
  return results.white + results.draws + results.black
}

async function read(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal })
  await requireResponse(response)
  return response.json()
}

async function write(method: 'PUT' | 'DELETE', url: string, body?: unknown): Promise<void> {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  await requireResponse(response)
}

async function requireResponse(response: Response) {
  if (response.ok) return
  if (response.status === 401) throw new ExplorerRequestError({ kind: 'not_connected' })
  let code: unknown = null
  try {
    const body: unknown = await response.json()
    code = isRecord(body) ? body.error : null
  } catch {
    code = null
  }
  if (code === 'session_unavailable') throw new ExplorerRequestError({ kind: 'session_unavailable' })
  if (response.status === 429) {
    const seconds = Number(response.headers.get('Retry-After'))
    throw new ExplorerRequestError({
      kind: 'rate_limited',
      retryAfterSeconds: Number.isInteger(seconds) && seconds > 0 && seconds <= 86_400 ? seconds : 60,
    })
  }
  if (code === 'lichess_unavailable' || code === 'invalid_lichess_response' || code === 'lichess_explorer_refused') {
    throw new ExplorerRequestError({ kind: 'lichess_unavailable' })
  }
  if (response.status === 400) throw new ExplorerRequestError({ kind: 'invalid' })
  throw new ExplorerRequestError({ kind: 'unavailable' })
}

function invalid() {
  return new ExplorerRequestError({ kind: 'unavailable' })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length <= maximum
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/
const SAN = /^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?)[+#]?$/
const FEN = /^[1-8pnbrqkPNBRQK/]{15,71} [wb] (-|K?Q?k?q?) (-|[a-h][36]) \d{1,3} \d{1,4}$/

function parseResults(value: unknown): Results {
  if (!isRecord(value) || !isCount(value.white) || !isCount(value.draws) || !isCount(value.black)) throw invalid()
  return { white: value.white, draws: value.draws, black: value.black }
}

function parseOpening(value: unknown): Opening | null {
  if (value === null || value === undefined) return null
  if (!isRecord(value) || !isText(value.eco, 3) || !isText(value.name, 160)) throw invalid()
  return { eco: value.eco, name: value.name }
}

function parseMove(value: unknown): ExplorerMove {
  if (!isRecord(value) || typeof value.uci !== 'string' || !UCI.test(value.uci) ||
      typeof value.san !== 'string' || !SAN.test(value.san)) throw invalid()
  const rating = value.averageRating
  if (rating !== null && rating !== undefined && !isCount(rating)) throw invalid()
  return { uci: value.uci, san: value.san, averageRating: typeof rating === 'number' ? rating : null, results: parseResults(value.results) }
}

function parsePlayer(value: unknown): Player {
  if (!isRecord(value) || !isText(value.name, 80) ||
      (value.rating !== null && !isCount(value.rating)) ||
      (value.title !== null && !isText(value.title, 4))) throw invalid()
  return { name: value.name, rating: value.rating as number | null, title: value.title as string | null }
}

function parseTopGame(value: unknown): TopGame {
  if (!isRecord(value) || !isText(value.id, 12) || typeof value.uci !== 'string' || !UCI.test(value.uci) ||
      (value.winner !== null && value.winner !== 'white' && value.winner !== 'black') ||
      (value.year !== null && !isCount(value.year))) throw invalid()
  return {
    id: value.id, uci: value.uci, white: parsePlayer(value.white), black: parsePlayer(value.black),
    winner: value.winner as TopGame['winner'], year: value.year as number | null,
  }
}

function parseList<T>(value: unknown, parse: (item: unknown) => T, maximum = 64): T[] {
  if (!Array.isArray(value) || value.length > maximum) throw invalid()
  return value.map(parse)
}

export function parseLichess(value: unknown): LichessStatistics {
  if (!isRecord(value) || !isText(value.fetchedAt, 40) || typeof value.stale !== 'boolean') throw invalid()
  return {
    opening: parseOpening(value.opening),
    results: parseResults(value.results),
    moves: parseList(value.moves, parseMove),
    topGames: parseList(value.topGames, parseTopGame),
    fetchedAt: value.fetchedAt,
    stale: value.stale,
  }
}

function parseRecent(value: unknown): RecentGame {
  if (!isRecord(value) || !isGameRef(value.source, value.id) || !isText(value.playedAt, 40) ||
      (value.ownerColor !== 'white' && value.ownerColor !== 'black') ||
      (value.ownerResult !== 'win' && value.ownerResult !== 'draw' && value.ownerResult !== 'loss') ||
      !isText(value.opponentName, 64) || (value.opponentRating !== null && !isCount(value.opponentRating)) ||
      !SPEEDS.includes(value.speed as Speed) ||
      (value.nextSan !== null && (typeof value.nextSan !== 'string' || !SAN.test(value.nextSan)))) throw invalid()
  return {
    game: { source: value.source, id: value.id } as GameRef,
    playedAt: value.playedAt,
    ownerColor: value.ownerColor,
    ownerResult: value.ownerResult,
    opponentName: value.opponentName,
    opponentRating: value.opponentRating as number | null,
    speed: value.speed as Speed,
    nextSan: value.nextSan as string | null,
  }
}

export function parseMyGames(value: unknown): MyGamesStatistics {
  if (!isRecord(value)) throw invalid()
  return {
    results: parseResults(value.results),
    moves: parseList(value.moves, (item) => {
      if (!isRecord(item)) throw invalid()
      return parseMove({ ...item, averageRating: null })
    }, 400),
    recentGames: parseList(value.recentGames, parseRecent, 8),
  }
}

function parseLine(value: unknown): Line {
  if (!isRecord(value) || typeof value.start !== 'string' || !FEN.test(value.start) ||
      typeof value.fen !== 'string' || !FEN.test(value.fen)) throw invalid()
  return {
    start: value.start,
    fen: value.fen,
    moves: parseList(value.moves, (item) => {
      if (!isRecord(item) || typeof item.uci !== 'string' || !UCI.test(item.uci) ||
          typeof item.san !== 'string' || !SAN.test(item.san) ||
          typeof item.fen !== 'string' || !FEN.test(item.fen)) throw invalid()
      return { uci: item.uci, san: item.san, fen: item.fen }
    }, 200),
  }
}

function parseStarter(value: unknown): StarterNote | null {
  if (value === null) return null
  if (!isRecord(value) || !isText(value.opening, 80) || !isText(value.title, 80) ||
      !isText(value.text, NOTE_LIMIT) || !Array.isArray(value.moves) || value.moves.length > 40 ||
      !value.moves.every((move) => typeof move === 'string' && SAN.test(move))) throw invalid()
  return { opening: value.opening, title: value.title, moves: value.moves as string[], text: value.text }
}

function parseNote(value: unknown): Note {
  if (!isRecord(value) || (value.source !== 'starter' && value.source !== 'owner') ||
      (value.opening !== null && !isText(value.opening, 80)) || (value.title !== null && !isText(value.title, 80)) ||
      !isText(value.text, NOTE_LIMIT) || (value.updatedAt !== null && !isText(value.updatedAt, 40))) throw invalid()
  return {
    source: value.source,
    opening: value.opening as string | null,
    title: value.title as string | null,
    text: value.text,
    starter: parseStarter(value.starter),
    updatedAt: value.updatedAt as string | null,
  }
}

function parseEntry(value: unknown): NoteEntry {
  if (!isRecord(value) || (value.source !== 'starter' && value.source !== 'owner') ||
      (value.opening !== null && !isText(value.opening, 80)) || (value.title !== null && !isText(value.title, 80)) ||
      !Array.isArray(value.moves) || value.moves.length > 40 ||
      !value.moves.every((move) => typeof move === 'string' && SAN.test(move)) ||
      !Array.isArray(value.uciMoves) || value.uciMoves.length !== value.moves.length ||
      !value.uciMoves.every((move) => typeof move === 'string' && UCI.test(move)) ||
      typeof value.fen !== 'string' || !FEN.test(value.fen) || !isText(value.excerpt, 200)) throw invalid()
  return {
    source: value.source, opening: value.opening as string | null, title: value.title as string | null,
    moves: value.moves as string[], uciMoves: value.uciMoves as string[], fen: value.fen, excerpt: value.excerpt,
  }
}

/** The explorer route: an optional start FEN and a line of UCI moves from it. */
export type ExplorerRoute = { from: string | null; moves: string[] }

export function explorerHref(route: ExplorerRoute): string {
  let href = '#/openings/explore'
  if (route.from !== null && route.from !== START_FEN) href += `/from/${encodeURIComponent(route.from)}`
  if (route.moves.length > 0) href += `/line/${route.moves.join(',')}`
  return href
}

/** Parses `#/openings/explore[/from/{fen}][/line/{uci,...}]`; null for any other hash. */
export function parseExplorerRoute(hash: string): ExplorerRoute | null {
  const match = /^#\/openings\/explore(?:\/from\/([^/]+))?(?:\/line\/([a-h1-8qrbn,]+))?$/.exec(hash)
  if (match === null) return null
  let from: string | null = null
  if (match[1] !== undefined) {
    try {
      from = decodeURIComponent(match[1])
    } catch {
      return null
    }
    if (!FEN.test(from)) return null
  }
  const moves = match[2] === undefined ? [] : match[2].split(',')
  if (moves.length > 200 || moves.some((move) => !UCI.test(move))) return null
  return { from, moves }
}

/** The study route, optionally playing one of the variation's puzzle packages. */
export type StudyRoute = ExplorerRoute & { puzzles: 'opening' | 'middlegame' | null }

/**
 * The "Study this variation" route: the same grammar as the explorer, under `#/openings/study`,
 * with `/puzzles/{opening|middlegame}` at the end while a puzzle package is played.
 */
export function studyHref(route: ExplorerRoute & { puzzles?: StudyRoute['puzzles'] }): string {
  const base = explorerHref(route).replace('#/openings/explore', '#/openings/study')
  return route.puzzles ? `${base}/puzzles/${route.puzzles}` : base
}

/** Parses `#/openings/study[/from/{fen}][/line/{uci,...}][/puzzles/{phase}]`; null for any other hash. */
export function parseStudyRoute(hash: string): StudyRoute | null {
  if (hash !== '#/openings/study' && !hash.startsWith('#/openings/study/')) return null
  const puzzles = /\/puzzles\/(opening|middlegame)$/.exec(hash)
  const base = puzzles === null ? hash : hash.slice(0, puzzles.index)
  const route = parseExplorerRoute(base.replace('#/openings/study', '#/openings/explore'))
  return route === null ? null : { ...route, puzzles: puzzles === null ? null : puzzles[1] as 'opening' | 'middlegame' }
}

export type StudyMove = { uci: string; san: string; fen: string }
export type MainLineMove = StudyMove & { games: number }
export type GameSummary = { id: string; white: Player; black: Player; winner: 'white' | 'black' | null; year: number | null }
export type StudyEnding = 'left_theory' | 'repetition' | 'ply_limit' | 'interrupted'
export type Variation = {
  start: string
  variation: StudyMove[]
  fen: string
  opening: Opening | null
  positionGames: number
  mainLine: MainLineMove[]
  ending: StudyEnding
  games: GameSummary[]
  stale: boolean
}
export type EngineLine = { moves: StudyMove[]; centipawns: number | null; mate: number | null }
export type MastersGame = {
  id: string
  white: Player
  black: Player
  result: '1-0' | '0-1' | '1/2-1/2' | '*'
  year: number | null
  event: string | null
  moves: StudyMove[]
  totalPlies: number
}

export type StudyFailure =
  | ExplorerFailure
  | { kind: 'engine_profile_missing' }
  | { kind: 'engine_profile_outdated' }
  | { kind: 'engine_busy' }
  | { kind: 'engine_unavailable' }
  | { kind: 'game_not_found' }
  | { kind: 'study_not_found' }
  | { kind: 'study_not_shareable' }
  | { kind: 'too_many_studies' }
  | { kind: 'study_empty' }
  | { kind: 'wikibooks_unavailable' }
  | { kind: 'playthrough_not_found' }
  | { kind: 'too_many_playthroughs' }

export class StudyRequestError extends Error {
  constructor(readonly failure: StudyFailure) {
    super(failure.kind)
  }
}

export async function fetchVariation(route: ExplorerRoute, signal?: AbortSignal): Promise<Variation> {
  return parseVariation(await post('/api/study/variation', { from: route.from, moves: route.moves }, signal))
}

export async function fetchEngineLine(fen: string, signal?: AbortSignal): Promise<EngineLine> {
  return parseEngineLine(await post('/api/study/engine-line', { fen }, signal))
}

export async function fetchMastersGame(id: string, signal?: AbortSignal): Promise<MastersGame> {
  if (!/^[A-Za-z0-9]{8,12}$/.test(id)) throw new StudyRequestError({ kind: 'invalid' })
  return parseMastersGame(await post(`/api/study/masters-games/${id}`, undefined, signal))
}

const STUDY_CODES: Record<string, StudyFailure> = {
  engine_profile_missing: { kind: 'engine_profile_missing' },
  engine_profile_outdated: { kind: 'engine_profile_outdated' },
  engine_busy: { kind: 'engine_busy' },
  engine_unavailable: { kind: 'engine_unavailable' },
  masters_game_not_found: { kind: 'game_not_found' },
  study_not_found: { kind: 'study_not_found' },
  study_not_shareable: { kind: 'study_not_shareable' },
  too_many_studies: { kind: 'too_many_studies' },
  study_empty: { kind: 'study_empty' },
  wikibooks_unavailable: { kind: 'wikibooks_unavailable' },
  playthrough_not_found: { kind: 'playthrough_not_found' },
  too_many_playthroughs: { kind: 'too_many_playthroughs' },
}

async function post(url: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
  return studyRequest('POST', url, body, signal)
}

/** One study request; a known error code becomes a {@link StudyRequestError}. Null for no content. */
async function studyRequest(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
  })
  if (!response.ok) {
    let code: unknown = null
    try {
      const failure: unknown = await response.clone().json()
      code = isRecord(failure) ? failure.error : null
    } catch {
      code = null
    }
    if (typeof code === 'string' && Object.hasOwn(STUDY_CODES, code)) throw new StudyRequestError(STUDY_CODES[code])
    try {
      await requireResponse(response)
    } catch (error: unknown) {
      if (error instanceof ExplorerRequestError) throw new StudyRequestError(error.failure)
      throw error
    }
  }
  if (response.status === 204) return null
  try {
    return await response.json()
  } catch {
    throw new StudyRequestError({ kind: 'unavailable' })
  }
}

function studyInvalid() {
  return new StudyRequestError({ kind: 'unavailable' })
}

function parseStudyMove(value: unknown): StudyMove {
  if (!isRecord(value) || typeof value.uci !== 'string' || !UCI.test(value.uci) ||
      typeof value.san !== 'string' || !SAN.test(value.san) ||
      typeof value.fen !== 'string' || !FEN.test(value.fen)) throw studyInvalid()
  return { uci: value.uci, san: value.san, fen: value.fen }
}

function studyList<T>(value: unknown, parse: (item: unknown) => T, maximum: number): T[] {
  if (!Array.isArray(value) || value.length > maximum) throw studyInvalid()
  return value.map(parse)
}

function studyPlayer(value: unknown): Player {
  try {
    return parsePlayer(value)
  } catch {
    throw studyInvalid()
  }
}

export function parseVariation(value: unknown): Variation {
  if (!isRecord(value) || typeof value.start !== 'string' || !FEN.test(value.start) ||
      typeof value.fen !== 'string' || !FEN.test(value.fen) || !isCount(value.positionGames) ||
      (value.ending !== 'left_theory' && value.ending !== 'repetition' && value.ending !== 'ply_limit' &&
        value.ending !== 'interrupted') ||
      typeof value.stale !== 'boolean') throw studyInvalid()
  let opening: Opening | null
  try {
    opening = parseOpening(value.opening)
  } catch {
    throw studyInvalid()
  }
  return {
    start: value.start,
    variation: studyList(value.variation, parseStudyMove, 200),
    fen: value.fen,
    opening,
    positionGames: value.positionGames,
    mainLine: studyList(value.mainLine, (item) => {
      if (!isRecord(item) || !isCount(item.games)) throw studyInvalid()
      return { ...parseStudyMove(item), games: item.games }
    }, 200),
    ending: value.ending,
    games: studyList(value.games, (item) => {
      if (!isRecord(item) || !isText(item.id, 12) || !/^[A-Za-z0-9]{8,12}$/.test(item.id) ||
          (item.winner !== null && item.winner !== 'white' && item.winner !== 'black') ||
          (item.year !== null && !isCount(item.year))) throw studyInvalid()
      return {
        id: item.id, white: studyPlayer(item.white), black: studyPlayer(item.black),
        winner: item.winner as GameSummary['winner'], year: item.year as number | null,
      }
    }, 10),
    stale: value.stale,
  }
}

function isScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) <= 100_000
}

export function parseEngineLine(value: unknown): EngineLine {
  if (!isRecord(value) || (value.centipawns !== null && !isScore(value.centipawns)) ||
      (value.mate !== null && !isScore(value.mate)) || (value.centipawns === null) === (value.mate === null)) {
    throw studyInvalid()
  }
  const moves = studyList(value.moves, parseStudyMove, 6)
  if (moves.length === 0) throw studyInvalid()
  return { moves, centipawns: value.centipawns as number | null, mate: value.mate as number | null }
}

export function parseMastersGame(value: unknown): MastersGame {
  if (!isRecord(value) || !isText(value.id, 12) ||
      (value.result !== '1-0' && value.result !== '0-1' && value.result !== '1/2-1/2' && value.result !== '*') ||
      (value.year !== null && !isCount(value.year)) || (value.event !== null && !isText(value.event, 120)) ||
      !isCount(value.totalPlies)) throw studyInvalid()
  return {
    id: value.id,
    white: studyPlayer(value.white),
    black: studyPlayer(value.black),
    result: value.result,
    year: value.year as number | null,
    event: value.event as string | null,
    moves: studyList(value.moves, parseStudyMove, 200),
    totalPlies: value.totalPlies,
  }
}

/** How long Stockfish searches each position around a playthrough move (owner decision, 2026-12-01). */
export type PlaythroughDepth = 'quick' | 'deep'
export type MoveVerdictLabel = 'none' | 'inaccuracy' | 'mistake' | 'blunder'
/** A score from White's side: centipawns or mate, the other null. */
export type WhiteScore = { centipawns: number | null; mate: number | null }
export type MoveJudgement = {
  playedBest: boolean
  label: MoveVerdictLabel
  mateEvent: 'none' | 'missed_mate' | 'allowed_mate'
  lossPercentagePoints: number
  /** White's expected score, 0–2000, before and after the move. */
  whiteExpectedBefore: number
  whiteExpectedAfter: number
  scoreBefore: WhiteScore
  /** Stockfish's line from the position before the move, starting with the better move. */
  bestLine: StudyMove[]
  /** Null when the move ended the game. */
  scoreAfter: WhiteScore | null
  /** Stockfish's line after the move, starting with its answer; empty when the game ended. */
  answerLine: StudyMove[]
  ending: 'none' | 'checkmate' | 'stalemate'
  /** The Game Review's finding for the move, for the coach card. */
  review: JudgedMove
}
/** White's expected score (0–2000) and the score from White's side, both null once the game ended. */
export type PositionScore = { whiteExpected: number; centipawns: number | null; mate: number | null }
export type PlaythroughReply = StudyMove & {
  source: 'masters' | 'stockfish'
  games: number | null
  ending: 'none' | 'checkmate' | 'stalemate'
  /** The position after the reply; null when it could not be searched. */
  evaluation: PositionScore | null
}
export type PlayedMove = {
  move: StudyMove
  judgement: MoveJudgement
  /** Null when the move ended the game. */
  reply: PlaythroughReply | null
  /** Whether the line is still in Masters theory for the next request. */
  theory: boolean
  /** Lichess could not answer, so Stockfish replied inside theory. */
  lichessFailed: boolean
}
export type PlayedReply = { reply: PlaythroughReply; theory: boolean; lichessFailed: boolean }

/** The other side's move into the position, for the tactic rules that look one move back. */
export type PreviousMove = { fen: string; move: string }

/** Judges the owner's move with Stockfish and plays the other side's reply. */
export async function playPlaythroughMove(
  fen: string, move: string, depth: PlaythroughDepth, theory: boolean, previous: PreviousMove | null, signal?: AbortSignal,
): Promise<PlayedMove> {
  return parsePlayedMove(await post('/api/study/playthrough/move',
    { fen, move, depth, theory, ...(previous === null ? {} : { previous }) }, signal))
}

/** The other side's move, for a playthrough that starts with the other side to move. */
export async function fetchPlaythroughReply(
  fen: string, depth: PlaythroughDepth, theory: boolean, signal?: AbortSignal,
): Promise<PlayedReply> {
  const value = await post('/api/study/playthrough/reply', { fen, depth, theory }, signal)
  if (!isRecord(value) || typeof value.theory !== 'boolean' || typeof value.lichessFailed !== 'boolean') throw studyInvalid()
  return { reply: parseReply(value.reply), theory: value.theory, lichessFailed: value.lichessFailed }
}

/** The longest game whose plies a playthrough move can be numbered with (move 9999 of a FEN). */
const MAX_PLAYTHROUGH_PLY = 20_000

function parsePlaythroughReview(value: unknown, move: unknown): JudgedMove {
  let review: JudgedMove
  try {
    review = parseJudgedMove(value, MAX_PLAYTHROUGH_PLY)
  } catch {
    throw studyInvalid()
  }
  if (!isRecord(move) || review.uci !== move.uci) throw studyInvalid()
  return review
}

function parseWhiteScore(value: unknown): WhiteScore {
  if (!isRecord(value) || (value.centipawns !== null && !isScore(value.centipawns)) ||
      (value.mate !== null && !isScore(value.mate)) || (value.centipawns === null) === (value.mate === null)) {
    throw studyInvalid()
  }
  return { centipawns: value.centipawns as number | null, mate: value.mate as number | null }
}

function isExpectedScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 2_000
}

function parseReply(value: unknown): PlaythroughReply {
  if (!isRecord(value) || (value.source !== 'masters' && value.source !== 'stockfish') ||
      (value.games !== null && !isCount(value.games)) || (value.source === 'masters') === (value.games === null) ||
      (value.ending !== 'none' && value.ending !== 'checkmate' && value.ending !== 'stalemate')) {
    throw studyInvalid()
  }
  return {
    ...parseStudyMove(value),
    source: value.source,
    games: value.games as number | null,
    ending: value.ending,
    evaluation: value.evaluation === null ? null : parsePositionScore(value.evaluation, value.ending !== 'none'),
  }
}

function parsePositionScore(value: unknown, ended: boolean): PositionScore {
  if (!isRecord(value) || !isExpectedScore(value.whiteExpected) ||
      (value.centipawns !== null && !isScore(value.centipawns)) || (value.mate !== null && !isScore(value.mate)) ||
      (ended ? value.centipawns !== null || value.mate !== null : (value.centipawns === null) === (value.mate === null))) {
    throw studyInvalid()
  }
  return { whiteExpected: value.whiteExpected, centipawns: value.centipawns as number | null, mate: value.mate as number | null }
}

export function parsePlayedMove(value: unknown): PlayedMove {
  if (!isRecord(value) || typeof value.theory !== 'boolean' || typeof value.lichessFailed !== 'boolean') throw studyInvalid()
  const judgement = parseJudgement(value.judgement, value.move)
  const ended = judgement.ending !== 'none'
  if (ended !== (value.reply === null)) throw studyInvalid()
  return {
    move: parseStudyMove(value.move),
    judgement,
    reply: ended ? null : parseReply(value.reply),
    theory: value.theory,
    lichessFailed: value.lichessFailed,
  }
}

/** Stockfish's judgement of {@code move}, as the move endpoint and a saved playthrough return it. */
function parseJudgement(judgement: unknown, move: unknown): MoveJudgement {
  if (!isRecord(judgement) || typeof judgement.playedBest !== 'boolean' ||
      (judgement.label !== 'none' && judgement.label !== 'inaccuracy' && judgement.label !== 'mistake' &&
        judgement.label !== 'blunder') ||
      (judgement.mateEvent !== 'none' && judgement.mateEvent !== 'missed_mate' && judgement.mateEvent !== 'allowed_mate') ||
      typeof judgement.lossPercentagePoints !== 'number' || !Number.isFinite(judgement.lossPercentagePoints) ||
      judgement.lossPercentagePoints < 0 || judgement.lossPercentagePoints > 100 ||
      !isExpectedScore(judgement.whiteExpectedBefore) || !isExpectedScore(judgement.whiteExpectedAfter) ||
      (judgement.ending !== 'none' && judgement.ending !== 'checkmate' && judgement.ending !== 'stalemate')) {
    throw studyInvalid()
  }
  const ended = judgement.ending !== 'none'
  const bestLine = studyList(judgement.bestLine, parseStudyMove, 8)
  const answerLine = studyList(judgement.answerLine, parseStudyMove, 8)
  if (bestLine.length === 0 || ended !== (answerLine.length === 0) || ended !== (judgement.scoreAfter === null)) {
    throw studyInvalid()
  }
  return {
    playedBest: judgement.playedBest,
    label: judgement.label,
    mateEvent: judgement.mateEvent,
    lossPercentagePoints: judgement.lossPercentagePoints,
    whiteExpectedBefore: judgement.whiteExpectedBefore,
    whiteExpectedAfter: judgement.whiteExpectedAfter,
    scoreBefore: parseWhiteScore(judgement.scoreBefore),
    bestLine,
    scoreAfter: ended ? null : parseWhiteScore(judgement.scoreAfter),
    answerLine,
    ending: judgement.ending,
    review: parsePlaythroughReview(judgement.review, move),
  }
}

/** A playthrough saved to Games, as the list shows it. */
export type SavedPlaythroughSummary = {
  id: number
  title: string | null
  startFen: string
  ownerSide: 'white' | 'black'
  plies: number
  inaccuracies: number
  mistakes: number
  blunders: number
  savedAt: string
}
/** One move of a saved line: the owner's with its judgement, or the other side's reply. */
export type SavedLineMove =
  | { move: StudyMove; by: 'owner'; judgement: MoveJudgement; theory: boolean; lichessFailed: boolean }
  | { move: StudyMove; by: 'other'; reply: PlaythroughReply; theory: boolean; lichessFailed: boolean }
export type OpenedPlaythrough = { playthrough: SavedPlaythroughSummary; moves: SavedLineMove[] }

export async function listPlaythroughs(signal?: AbortSignal): Promise<SavedPlaythroughSummary[]> {
  const value = await studyRequest('GET', '/api/playthroughs', undefined, signal)
  if (!isRecord(value)) throw studyInvalid()
  return studyList(value.playthroughs, parsePlaythroughSummary, 500)
}

export async function openPlaythrough(id: number, signal?: AbortSignal): Promise<OpenedPlaythrough> {
  if (!Number.isSafeInteger(id) || id <= 0) throw new StudyRequestError({ kind: 'invalid' })
  const value = await studyRequest('GET', `/api/playthroughs/${id}`, undefined, signal)
  if (!isRecord(value)) throw studyInvalid()
  return {
    playthrough: parsePlaythroughSummary(value.playthrough),
    moves: studyList(value.moves, (item): SavedLineMove => {
      if (!isRecord(item) || typeof item.theory !== 'boolean' || typeof item.lichessFailed !== 'boolean') throw studyInvalid()
      const move = parseStudyMove(item.move)
      if (item.by === 'owner') {
        return { move, by: 'owner', judgement: parseJudgement(item.judgement, item.move), theory: item.theory, lichessFailed: item.lichessFailed }
      }
      if (item.by !== 'other') throw studyInvalid()
      const reply = parseReply(item.reply)
      if (reply.uci !== move.uci) throw studyInvalid()
      return { move, by: 'other', reply, theory: item.theory, lichessFailed: item.lichessFailed }
    }, 400),
  }
}

/** What a save sends: the line on the board, with engine lines as UCI. */
export type PlaythroughDraft = { title: string | null; startFen: string; ownerSide: 'white' | 'black'; moves: SavedLineMove[] }

/** Saves a new playthrough, or replaces saved playthrough {@code id}; returns its id. */
export async function savePlaythrough(draft: PlaythroughDraft, id: number | null): Promise<number> {
  const body = {
    title: draft.title,
    startFen: draft.startFen,
    ownerSide: draft.ownerSide,
    moves: draft.moves.map((item) => item.by === 'owner'
      ? {
        uci: item.move.uci, by: 'owner', theory: item.theory, lichessFailed: item.lichessFailed,
        judgement: {
          ...item.judgement,
          bestLine: item.judgement.bestLine.map((move) => move.uci),
          answerLine: item.judgement.answerLine.map((move) => move.uci),
        },
      }
      : {
        uci: item.move.uci, by: 'other', theory: item.theory, lichessFailed: item.lichessFailed,
        reply: { source: item.reply.source, games: item.reply.games, evaluation: item.reply.evaluation },
      }),
  }
  const value = id === null
    ? await post('/api/playthroughs', body)
    : await studyRequest('PUT', `/api/playthroughs/${id}`, body)
  if (!isRecord(value) || !Number.isSafeInteger(value.id) || (value.id as number) <= 0) throw studyInvalid()
  return value.id as number
}

export async function deletePlaythrough(id: number): Promise<void> {
  await studyRequest('DELETE', `/api/playthroughs/${id}`)
}

function parsePlaythroughSummary(value: unknown): SavedPlaythroughSummary {
  if (!isRecord(value) || !Number.isSafeInteger(value.id) || (value.id as number) <= 0 ||
      (value.title !== null && !isText(value.title, 120)) || typeof value.startFen !== 'string' || !FEN.test(value.startFen) ||
      (value.ownerSide !== 'white' && value.ownerSide !== 'black') || !isCount(value.plies) ||
      !isCount(value.inaccuracies) || !isCount(value.mistakes) || !isCount(value.blunders) ||
      typeof value.savedAt !== 'string' || Number.isNaN(Date.parse(value.savedAt))) throw studyInvalid()
  return {
    id: value.id as number, title: value.title as string | null, startFen: value.startFen, ownerSide: value.ownerSide,
    plies: value.plies, inaccuracies: value.inaccuracies, mistakes: value.mistakes, blunders: value.blunders,
    savedAt: value.savedAt,
  }
}

/** Stockfish's score from White's side as text, such as "+0.35" or "Mate in 3 for Black". */
export function scoreText(line: Pick<EngineLine, 'centipawns' | 'mate'>): string {
  if (line.mate !== null) return `Mate in ${Math.abs(line.mate)} for ${line.mate > 0 ? 'White' : 'Black'}`
  const pawns = (line.centipawns ?? 0) / 100
  return `${pawns > 0 ? '+' : pawns < 0 ? '−' : ''}${Math.abs(pawns).toFixed(2)}`
}

export type StarterStudy = { id: string; opening: string; name: string; author: string; url: string; added: boolean }
export type SavedStudy = { id: string; name: string; author: string | null; chapters: number; fetchedAt: string; url: string }
export type StudySources = { starters: StarterStudy[]; studies: SavedStudy[]; limit: number }
export type StudyMatch = {
  study: SavedStudy
  chapterIndex: number
  chapterName: string
  chapterUrl: string
  ply: number
  comment: string | null
  next: string[]
}
export type ChapterMove = StudyMove & { comment: string | null }
export type StudyChapter = {
  study: SavedStudy
  chapterIndex: number
  name: string
  url: string
  start: string
  intro: string | null
  moves: ChapterMove[]
}
export type WikibooksPage = {
  title: string
  url: string
  plies: number
  text: string
  fetchedAt: string
  stale: boolean
  license: string
}


export async function fetchSources(signal?: AbortSignal): Promise<StudySources> {
  const body = await studyRead('/api/study/sources', signal)
  if (!isRecord(body) || !isCount(body.limit)) throw studyInvalid()
  return {
    starters: studyList(body.starters, (item) => {
      if (!isRecord(item) || typeof item.id !== 'string' || !STUDY_ID.test(item.id) || !isText(item.opening, 80) ||
          !isText(item.name, 200) || !isText(item.author, 100) || item.url !== `https://lichess.org/study/${item.id}` ||
          typeof item.added !== 'boolean') throw studyInvalid()
      return { id: item.id, opening: item.opening, name: item.name, author: item.author, url: item.url, added: item.added }
    }, 40),
    studies: studyList(body.studies, parseSavedStudy, 100),
    limit: body.limit,
  }
}

export async function addStudy(link: string): Promise<SavedStudy> {
  return parseSavedStudy(await post('/api/study/sources', { link }))
}

export async function removeStudy(id: string): Promise<void> {
  if (!STUDY_ID.test(id)) throw new StudyRequestError({ kind: 'invalid' })
  await studyWrite('DELETE', `/api/study/sources/${id}`)
}

export async function fetchStudiesAt(fen: string, signal?: AbortSignal): Promise<StudyMatch[]> {
  const body = await studyRead(`/api/study/sources/at?${new URLSearchParams({ fen })}`, signal)
  if (!isRecord(body)) throw studyInvalid()
  return studyList(body.matches, (item) => {
    if (!isRecord(item) || !isCount(item.chapterIndex) || !isText(item.chapterName, 200) ||
        !isLichessStudyUrl(item.chapterUrl) || !isCount(item.ply) ||
        (item.comment !== null && !isText(item.comment, 2000)) ||
        !Array.isArray(item.next) || item.next.length > 6 ||
        !item.next.every((san) => typeof san === 'string' && SAN.test(san))) throw studyInvalid()
    return {
      study: parseSavedStudy(item.study), chapterIndex: item.chapterIndex, chapterName: item.chapterName,
      chapterUrl: item.chapterUrl, ply: item.ply, comment: item.comment as string | null, next: item.next as string[],
    }
  }, 20)
}

export async function fetchChapter(studyId: string, chapterIndex: number, signal?: AbortSignal): Promise<StudyChapter> {
  if (!STUDY_ID.test(studyId) || !Number.isInteger(chapterIndex) || chapterIndex < 0 || chapterIndex >= MAX_CHAPTERS) {
    throw new StudyRequestError({ kind: 'invalid' })
  }
  const body = await studyRead(`/api/study/sources/${studyId}/chapters/${chapterIndex}`, signal)
  if (!isRecord(body) || !isCount(body.chapterIndex) || !isText(body.name, 200) || !isLichessStudyUrl(body.url) ||
      typeof body.start !== 'string' || !FEN.test(body.start) ||
      (body.intro !== null && !isText(body.intro, 4000))) throw studyInvalid()
  return {
    study: parseSavedStudy(body.study),
    chapterIndex: body.chapterIndex,
    name: body.name,
    url: body.url,
    start: body.start,
    intro: body.intro as string | null,
    moves: studyList(body.moves, (item) => {
      if (!isRecord(item) || (item.comment !== null && !isText(item.comment, 2000))) throw studyInvalid()
      return { ...parseStudyMove(item), comment: item.comment as string | null }
    }, 400),
  }
}

/** The nearest Wikibooks page for a line from the standard start, or null when there is none. */
export async function fetchWikibooks(route: ExplorerRoute, signal?: AbortSignal): Promise<WikibooksPage | null> {
  const body = await post('/api/study/wikibooks', { from: route.from, moves: route.moves }, signal)
  if (!isRecord(body) || (body.status !== 'found' && body.status !== 'none')) throw studyInvalid()
  if (body.status === 'none') return null
  const page = body.page
  if (!isRecord(page) || !isText(page.title, 600) || typeof page.url !== 'string' ||
      !page.url.startsWith('https://en.wikibooks.org/wiki/Chess_Opening_Theory') || !isCount(page.plies) ||
      !isText(page.text, 20_000) || !isText(page.fetchedAt, 40) || typeof page.stale !== 'boolean' ||
      !isText(page.license, 40)) throw studyInvalid()
  return {
    title: page.title, url: page.url, plies: page.plies, text: page.text,
    fetchedAt: page.fetchedAt, stale: page.stale, license: page.license,
  }
}

const STUDY_ID = /^[A-Za-z0-9]{8}$/
/** The most chapters a Lichess study has. */
const MAX_CHAPTERS = 64

function isLichessStudyUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https:\/\/lichess\.org\/study\/[A-Za-z0-9]{8}(\/[A-Za-z0-9]{8})?$/.test(value)
}

function parseSavedStudy(value: unknown): SavedStudy {
  if (!isRecord(value) || typeof value.id !== 'string' || !STUDY_ID.test(value.id) || !isText(value.name, 200) ||
      (value.author !== null && !isText(value.author, 100)) || !isCount(value.chapters) ||
      !isText(value.fetchedAt, 40) || value.url !== `https://lichess.org/study/${value.id}`) throw studyInvalid()
  return {
    id: value.id, name: value.name, author: value.author as string | null, chapters: value.chapters,
    fetchedAt: value.fetchedAt, url: value.url,
  }
}

async function studyRead(url: string, signal?: AbortSignal): Promise<unknown> {
  return studyRequest('GET', url, undefined, signal)
}

async function studyWrite(method: 'DELETE', url: string): Promise<void> {
  await studyRequest(method, url)
}
