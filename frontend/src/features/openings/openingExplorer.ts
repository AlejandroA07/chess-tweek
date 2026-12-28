import type {
  ChapterBody,
  ChapterMoveBody,
  EngineLineResponse,
  EvaluationResponse,
  GameSpeed,
  GameSummaryResponse,
  JudgementResponse,
  LichessExplorerResponse,
  LineMoveResponse,
  LineResponse,
  MainLineMoveResponse,
  MastersGameResponse,
  MatchBody,
  MatchesBody,
  MovePlayedResponse,
  MyGamesGameResponse,
  MyGamesResponse,
  NoteBody,
  NoteResponse,
  NotesResponse,
  NoteSummary,
  OpenedResponse,
  OpeningExplorerOpeningResponse,
  OpeningExplorerPlayerResponse,
  PageBody,
  PlaythroughReplyResponse,
  ReplyPlayedResponse,
  ResultsResponse,
  SavedPlaythroughsListResponse,
  SavedPlaythroughsSavedResponse,
  SavedPlaythroughsSummaryResponse,
  ScoreResponse,
  SourcesBody,
  SideLineAtBody,
  StudyBody,
  StudyMoveResponse,
  StudyVariationResponse,
  TopGameResponse,
  WikibooksBody,
} from '../../shared/api/apiTypes'
import { isGameRef, type GameRef } from '../games/gameRef'
import type { JudgedMove } from '../games/reviewData'
import { errorCode } from '../../shared/api/responseErrorCode'
import { ExplorerRequestError, read, requireResponse, type ExplorerFailure } from './explorerNotes'
import type { ExplorerRoute } from './explorerRoutes'

export { ExplorerRequestError, type ExplorerFailure } from './explorerNotes'
export {
  START_FEN, explorerHref, parseExplorerRoute, parseStudyRoute, studyHref, type ExplorerRoute, type StudyRoute,
} from './explorerRoutes'

/**
 * The client for `/api/explorer` and the study pages. The response shapes are generated from the
 * backend's records (spec 5.4); the client still checks the links it shows from them.
 */

export const NOTE_LIMIT = 4000
/** Every read of the owner's notes starts with this key, so saving a note refreshes them all. */
export const NOTES_QUERY = ['notes'] as const

export type Database = 'masters' | 'lichess' | 'mine'
export type Speed = GameSpeed
export const SPEEDS: readonly Speed[] = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence']
export const SPEED_LABELS: Record<Speed, string> = {
  ultraBullet: 'UltraBullet', bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid',
  classical: 'Classical', correspondence: 'Correspondence',
}
/** The Lichess explorer's rating groups; each runs from its value to the next one. */
export const RATING_GROUPS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500] as const
export type RatingGroup = (typeof RATING_GROUPS)[number]

export type Results = ResultsResponse
export type Opening = OpeningExplorerOpeningResponse
/** `averageRating` is null in the owner's games, which do not count it. */
export type ExplorerMove = {
  uci: string
  san: string
  averageRating: number | null
  results: Results
}
export type Player = OpeningExplorerPlayerResponse
export type TopGame = TopGameResponse
export type LichessStatistics = LichessExplorerResponse
export type RecentGame = Omit<MyGamesGameResponse, 'source' | 'id'> & { game: GameRef }
export type MyGamesStatistics = { results: Results; moves: ExplorerMove[]; recentGames: RecentGame[] }

export type LineStep = LineMoveResponse
export type Line = LineResponse

export type Note = NoteBody
export type MyGamesFilter = { color: '' | 'white' | 'black'; speed: '' | Speed; source: '' | 'lichess' | 'chesscom' }

export async function fetchLine(from: string | null, moves: readonly string[], signal?: AbortSignal): Promise<Line> {
  const query = new URLSearchParams()
  if (from !== null) query.set('from', from)
  if (moves.length > 0) query.set('moves', moves.join(','))
  return await read(`/api/explorer/line?${query}`, signal) as Line
}

export async function fetchMasters(fen: string, signal?: AbortSignal): Promise<LichessStatistics> {
  return await read(`/api/explorer/masters?${new URLSearchParams({ fen })}`, signal) as LichessStatistics
}

export async function fetchLichess(
  fen: string, speeds: readonly Speed[], ratings: readonly RatingGroup[], signal?: AbortSignal,
): Promise<LichessStatistics> {
  const query = new URLSearchParams({ fen })
  if (speeds.length > 0) query.set('speeds', speeds.join(','))
  if (ratings.length > 0) query.set('ratings', ratings.join(','))
  return await read(`/api/explorer/lichess?${query}`, signal) as LichessStatistics
}

export async function fetchMyGames(fen: string, filter: MyGamesFilter, signal?: AbortSignal): Promise<MyGamesStatistics> {
  const query = new URLSearchParams({ fen })
  if (filter.color !== '') query.set('color', filter.color)
  if (filter.speed !== '') query.set('speed', filter.speed)
  if (filter.source !== '') query.set('source', filter.source)
  return myGames(await read(`/api/explorer/my-games?${query}`, signal) as MyGamesResponse)
}

export async function fetchNote(fen: string, signal?: AbortSignal): Promise<Note | null> {
  return (await read(`/api/explorer/notes?${new URLSearchParams({ fen })}`, signal) as NoteResponse).note
}

/** Every note, the last changed first, with the start of its text. */
export async function fetchNotes(signal?: AbortSignal): Promise<NoteSummary[]> {
  return (await read('/api/explorer/notes/list', signal) as NotesResponse).notes
}

export async function saveNote(fen: string, text: string): Promise<void> {
  await write('PUT', '/api/explorer/notes', { fen, text })
}

export async function deleteNote(fen: string): Promise<void> {
  await write('DELETE', `/api/explorer/notes?${new URLSearchParams({ fen })}`)
}

/** The share of games, rounded to whole percent, as text. */
export function percent(part: number, total: number): string {
  return total === 0 ? '0%' : `${Math.round((part / total) * 100)}%`
}

export function games(results: Results): number {
  return results.white + results.draws + results.black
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

/** The owner's games, with each recent game's reference checked, because the page links to it. */
function myGames(value: MyGamesResponse): MyGamesStatistics {
  return {
    results: value.results,
    moves: value.moves.map((move) => ({ ...move, averageRating: null })),
    recentGames: value.recentGames.map(({ source, id, ...game }) => {
      if (!isGameRef(source, id)) throw new ExplorerRequestError({ kind: 'unavailable' })
      return { ...game, game: { source, id } }
    }),
  }
}

export type StudyMove = StudyMoveResponse
export type MainLineMove = MainLineMoveResponse
export type GameSummary = GameSummaryResponse
export type StudyEnding = StudyVariationResponse['ending']
export type Variation = StudyVariationResponse
export type EngineLine = EngineLineResponse
export type MastersGame = MastersGameResponse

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

/**
 * Hands a lost session to the app and returns any other study failure, or null for a lost
 * session or a cancelled request.
 */
export function studyFailure(
  error: unknown,
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void,
): StudyFailure | null {
  if (error instanceof DOMException && error.name === 'AbortError') return null
  const failure: StudyFailure = error instanceof StudyRequestError ? error.failure : { kind: 'unavailable' }
  if (failure.kind === 'not_connected' || failure.kind === 'session_unavailable') {
    onSessionFailure(failure.kind)
    return null
  }
  return failure
}

export async function fetchVariation(route: ExplorerRoute, signal?: AbortSignal): Promise<Variation> {
  return await post('/api/study/variation', { from: route.from, moves: route.moves }, signal) as Variation
}

export async function fetchEngineLine(fen: string, signal?: AbortSignal): Promise<EngineLine> {
  return await post('/api/study/engine-line', { fen }, signal) as EngineLine
}

export async function fetchMastersGame(id: string, signal?: AbortSignal): Promise<MastersGame> {
  if (!/^[A-Za-z0-9]{8,12}$/.test(id)) throw new StudyRequestError({ kind: 'invalid' })
  return await post(`/api/study/masters-games/${id}`, undefined, signal) as MastersGame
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
    const code = await errorCode(response.clone())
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

/** How long Stockfish searches each position around a playthrough move (owner decision, 2026-12-01). */
export type PlaythroughDepth = 'quick' | 'deep'
export type MoveVerdictLabel = 'none' | 'inaccuracy' | 'mistake' | 'blunder'
/** A score from White's side: centipawns or mate, the other null. */
export type WhiteScore = ScoreResponse
/**
 * `whiteExpectedBefore` and `whiteExpectedAfter` are White's expected score, 0–2000. `bestLine` is
 * Stockfish's line from the position before the move, starting with the better move; `answerLine`
 * its line after the move, starting with its answer, and empty when the game ended, as `scoreAfter`
 * is null. `review` is the Game Review's finding for the move, for the coach card.
 */
export type MoveJudgement = Omit<JudgementResponse, 'review'> & { review: JudgedMove }
/** White's expected score (0–2000) and the score from White's side, both null once the game ended. */
export type PositionScore = EvaluationResponse
/** `evaluation` is the position after the reply; null when it could not be searched. */
export type PlaythroughReply = PlaythroughReplyResponse
/**
 * `reply` is null when the move ended the game; `theory` whether the line is still in Masters theory
 * for the next request; `lichessFailed` that Lichess could not answer, so Stockfish replied inside theory.
 */
export type PlayedMove = Omit<MovePlayedResponse, 'judgement'> & { judgement: MoveJudgement }
export type PlayedReply = ReplyPlayedResponse

/** The other side's move into the position, for the tactic rules that look one move back. */
export type PreviousMove = { fen: string; move: string }

/** Judges the owner's move with Stockfish and plays the other side's reply. */
export async function playPlaythroughMove(
  fen: string, move: string, depth: PlaythroughDepth, theory: boolean, previous: PreviousMove | null, signal?: AbortSignal,
): Promise<PlayedMove> {
  const value = await post('/api/study/playthrough/move',
    { fen, move, depth, theory, ...(previous === null ? {} : { previous }) }, signal) as MovePlayedResponse
  return { ...value, judgement: judgement(value.judgement) }
}

/** The other side's move, for a playthrough that starts with the other side to move. */
export async function fetchPlaythroughReply(
  fen: string, depth: PlaythroughDepth, theory: boolean, signal?: AbortSignal,
): Promise<PlayedReply> {
  return await post('/api/study/playthrough/reply', { fen, depth, theory }, signal) as PlayedReply
}

/** Stockfish's judgement, with the Game Review's finding in the Game Review's types. */
function judgement(value: JudgementResponse): MoveJudgement {
  return { ...value, review: value.review as JudgedMove }
}

/** A playthrough saved to Games, as the list shows it. */
export type SavedPlaythroughSummary = SavedPlaythroughsSummaryResponse
/** One move of a saved line: the owner's with its judgement, or the other side's reply. */
export type SavedLineMove =
  | { move: StudyMove; by: 'owner'; judgement: MoveJudgement; theory: boolean; lichessFailed: boolean }
  | { move: StudyMove; by: 'other'; reply: PlaythroughReply; theory: boolean; lichessFailed: boolean }
export type OpenedPlaythrough = { playthrough: SavedPlaythroughSummary; moves: SavedLineMove[] }

export async function listPlaythroughs(signal?: AbortSignal): Promise<SavedPlaythroughSummary[]> {
  return (await studyRequest('GET', '/api/playthroughs', undefined, signal) as SavedPlaythroughsListResponse).playthroughs
}

export async function openPlaythrough(id: number, signal?: AbortSignal): Promise<OpenedPlaythrough> {
  if (!Number.isSafeInteger(id) || id <= 0) throw new StudyRequestError({ kind: 'invalid' })
  const value = await studyRequest('GET', `/api/playthroughs/${id}`, undefined, signal) as OpenedResponse
  return {
    playthrough: value.playthrough,
    moves: value.moves.map((item): SavedLineMove => {
      const { move, theory, lichessFailed } = item
      if (item.by === 'owner' && item.judgement !== null) {
        return { move, by: 'owner', judgement: judgement(item.judgement), theory, lichessFailed }
      }
      if (item.by === 'other' && item.reply !== null) return { move, by: 'other', reply: item.reply, theory, lichessFailed }
      throw studyInvalid()
    }),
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
  return (value as SavedPlaythroughsSavedResponse).id
}

export async function deletePlaythrough(id: number): Promise<void> {
  await studyRequest('DELETE', `/api/playthroughs/${id}`)
}

/** Stockfish's score from White's side as text, such as "+0.35" or "Mate in 3 for Black". */
export function scoreText(line: Pick<EngineLine, 'centipawns' | 'mate'>): string {
  if (line.mate !== null) return `Mate in ${Math.abs(line.mate)} for ${line.mate > 0 ? 'White' : 'Black'}`
  const pawns = (line.centipawns ?? 0) / 100
  return `${pawns > 0 ? '+' : pawns < 0 ? '−' : ''}${Math.abs(pawns).toFixed(2)}`
}

export type SavedStudy = StudyBody
export type StudySources = SourcesBody
export type StudyMatch = MatchBody
export type StudyMatches = MatchesBody
export type StudySideLine = SideLineAtBody
export type ChapterMove = ChapterMoveBody
export type StudyChapter = ChapterBody
export type WikibooksPage = PageBody

export async function fetchSources(signal?: AbortSignal): Promise<StudySources> {
  const value = await studyRead('/api/study/sources', signal) as StudySources
  value.studies.forEach(studyLink)
  return value
}

export async function addStudy(link: string): Promise<SavedStudy> {
  return studyLink(await post('/api/study/sources', { link }) as SavedStudy)
}

export async function removeStudy(id: string): Promise<void> {
  if (!STUDY_ID.test(id)) throw new StudyRequestError({ kind: 'invalid' })
  await studyWrite('DELETE', `/api/study/sources/${id}`)
}

export async function fetchStudiesAt(fen: string, signal?: AbortSignal): Promise<StudyMatches> {
  const value = await studyRead(`/api/study/sources/at?${new URLSearchParams({ fen })}`, signal) as MatchesBody
  for (const match of value.matches) {
    studyLink(match.study)
    if (!isLichessStudyUrl(match.chapterUrl)) throw studyInvalid()
  }
  return value
}

/** One line of a saved chapter, from the chapter's start: the main line for 0, otherwise that side line. */
export async function fetchChapter(studyId: string, chapterIndex: number, line: number, signal?: AbortSignal): Promise<StudyChapter> {
  if (!STUDY_ID.test(studyId) || !Number.isInteger(chapterIndex) || chapterIndex < 0 || chapterIndex >= MAX_CHAPTERS
    || !Number.isInteger(line) || line < 0) {
    throw new StudyRequestError({ kind: 'invalid' })
  }
  const value = await studyRead(`/api/study/sources/${studyId}/chapters/${chapterIndex}${line === 0 ? '' : `?line=${line}`}`, signal) as StudyChapter
  studyLink(value.study)
  if (!isLichessStudyUrl(value.url)) throw studyInvalid()
  return value
}

/** The nearest Wikibooks page for a line from the standard start, or null when there is none. */
export async function fetchWikibooks(route: ExplorerRoute, signal?: AbortSignal): Promise<WikibooksPage | null> {
  const value = await post('/api/study/wikibooks', { from: route.from, moves: route.moves }, signal) as WikibooksBody
  if (value.status === 'none' || value.page === null) return null
  // The page links to Wikibooks, so the link must stay on its opening theory pages.
  if (!value.page.url.startsWith('https://en.wikibooks.org/wiki/Chess_Opening_Theory')) throw studyInvalid()
  return value.page
}

const STUDY_ID = /^[A-Za-z0-9]{8}$/
/** The most chapters a Lichess study has. */
const MAX_CHAPTERS = 64

function isLichessStudyUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https:\/\/lichess\.org\/study\/[A-Za-z0-9]{8}(\/[A-Za-z0-9]{8})?$/.test(value)
}

/** The page links to a study, so its address must be the Lichess study it names. */
function studyLink<T extends { id: string; url: string }>(study: T): T {
  if (!STUDY_ID.test(study.id) || study.url !== `https://lichess.org/study/${study.id}`) throw studyInvalid()
  return study
}

async function studyRead(url: string, signal?: AbortSignal): Promise<unknown> {
  return studyRequest('GET', url, undefined, signal)
}

async function studyWrite(method: 'DELETE', url: string): Promise<void> {
  await studyRequest(method, url)
}
