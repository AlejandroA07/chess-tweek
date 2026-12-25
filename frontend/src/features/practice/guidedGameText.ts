import {
  GameRequestError,
  type Attempt,
  type GameMove,
  type GuidedGame,
  type Opponent,
  type Review,
  type SavedGame,
  type Side,
} from './guidedGameApi'
import type { CatalogGame } from '../games/gameCatalog'
import { stockfishName } from './botRatings'
import { movesText } from '../../shared/chess/moveCount'

/** How each review label reads: on its own, and in a sentence about a move. */
const LABELS: Record<Review['label'], { word: string; phrase: string }> = {
  none: { word: 'no error', phrase: '' },
  inaccuracy: { word: 'inaccuracy', phrase: 'an inaccuracy' },
  mistake: { word: 'mistake', phrase: 'a mistake' },
  blunder: { word: 'blunder', phrase: 'a blunder' },
}

function labelWord(review: Review) {
  return LABELS[review.label].word
}

/**
 * The verdict on an owner move, as the heading of its panel, or null when it was Stockfish's own
 * first choice: only errors, and an OK move that was not the best, are named (owner request,
 * 2026-12-09). {@code move} is the numbered move, "5. h3".
 */
export function verdictHeading(move: string, review: Review, playedBest: boolean) {
  if (review.label !== 'none') return `${move} is ${LABELS[review.label].phrase}`
  if (review.mateEvent === 'missed_mate') return `${move} missed a forced mate`
  if (review.mateEvent === 'allowed_mate') return `${move} allows a forced mate`
  return playedBest ? null : `${move} is OK`
}

/** What an error cost, under its heading; empty for a move with no label. */
export function verdictDetail(review: Review) {
  if (review.label === 'none') return ''
  const mate = review.mateEvent === 'missed_mate'
    ? ' It missed a forced mate.'
    : review.mateEvent === 'allowed_mate' ? ' It allows a forced mate.' : ''
  return `Your expected score fell by ${review.lossPercentagePoints.toFixed(1)} percentage points.${mate}`
}

/**
 * A kept owner move's error, if any, and retries, for the game record: a move with no error is not
 * labelled, and a missed or allowed mate is named even without a label.
 */
export function ownerMoveNote(attempts: Attempt[]) {
  const kept = attempts.find((attempt) => attempt.state === 'kept')
  const retries = attempts.filter((attempt) => attempt.state === 'retried').length
  const review = kept?.review ?? null
  const label = review === null ? ''
    : review.label !== 'none' ? ` ${labelWord(review)}`
      : review.mateEvent === 'missed_mate' ? ' missed mate'
        : review.mateEvent === 'allowed_mate' ? ' allowed mate' : ''
  return `${label}${retries === 0 ? '' : retries === 1 ? ' (retried once)' : ` (retried ${retries} times)`}`
}

export function resultSentence(game: GuidedGame) {
  switch (game.result) {
    case 'stopped':
      return 'You stopped the game.'
    case 'draw':
      return drawSentence(game.ending)
    case 'white_wins':
    case 'black_wins':
      return (game.result === 'white_wins') === (game.ownerSide === 'white')
        ? 'You won by checkmate.'
        : `${game.opponent.kind === 'stockfish' ? 'Stockfish' : 'Your opponent'} won by checkmate.`
    default:
      return ''
  }
}

function drawSentence(ending: GuidedGame['ending']) {
  switch (ending) {
    case 'stalemate':
      return 'Draw by stalemate.'
    case 'insufficient_material':
      return 'Draw: neither side has enough material to mate.'
    case 'threefold_repetition':
      return 'Draw by threefold repetition.'
    case 'fifty_move_rule':
      return 'Draw by the fifty-move rule.'
    case 'move_limit':
      return 'Draw: the game reached the longest game kept here.'
    default:
      return 'Draw.'
  }
}

/** "1 mistake", "2 mistakes". */
function count(value: number, singular: string, pluralForm = `${singular}s`) {
  return `${value} ${value === 1 ? singular : pluralForm}`
}

export function savedSummary(entry: SavedGame) {
  const moves = movesText(entry.plies)
  const status = entry.phase === 'finished'
    ? entry.result === 'stopped' ? 'stopped' : 'finished'
    : 'in progress'
  const errors = entry.inaccuracies + entry.mistakes + entry.blunders
  const marks = errors === 0
    ? 'no errors among kept moves'
    : [count(entry.inaccuracies, 'inaccuracy', 'inaccuracies'), count(entry.mistakes, 'mistake'), count(entry.blunders, 'blunder')].join(', ')
  const retries = entry.retries === 0 ? '' : entry.retries === 1 ? '; 1 retry' : `; ${entry.retries} retries`
  return `${sideName(entry.ownerSide)} against ${opponentName(entry.opponent, entry.rating)}; ${moves}, ${status}; ${marks}${retries}`
}

/** The rating range the common replies come from, as the owner reads it. */
export const COMMON_REPLY_RANGE = '1400–1999'

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(rank: number) {
  const tens = rank % 100
  if (tens >= 11 && tens <= 13) return `${rank}th`
  return `${rank}${rank % 10 === 1 ? 'st' : rank % 10 === 2 ? 'nd' : rank % 10 === 3 ? 'rd' : 'th'}`
}

/** "Stockfish 1500", "the most played replies", "the 2nd most played replies", "replies ranked 1st to 3rd". */
export function opponentName(opponent: Opponent, rating: number) {
  if (opponent.kind === 'stockfish') return stockfishName(rating)
  if (opponent.from !== opponent.to) return `replies ranked ${ordinal(opponent.from)} to ${ordinal(opponent.to)} most played`
  return opponent.from === 1 ? 'the most played replies' : `the ${ordinal(opponent.from)} most played replies`
}

/** How an opponent's move was chosen, for the game record; empty for owner and opening moves. */
export function replyNote(move: GameMove, game: GuidedGame) {
  if (move.byOwner || move.ply < game.openingPlies) return ''
  if (move.manual) return 'your choice'
  if (move.reply !== null) {
    const games = move.reply.games === 1 ? '1 game' : `${move.reply.games.toLocaleString('en-US')} games`
    const rank = move.reply.rank === 1 ? 'most played' : `${ordinal(move.reply.rank)} most played`
    // The reply count and the game count read as two numbers, not one ("of 12, 240,528,673").
    const listed = move.reply.listed === 1 ? '1 reply' : `${move.reply.listed} replies`
    return `${rank} of ${listed} · ${games}`
  }
  return game.opponent.kind === 'common_replies' ? 'Stockfish' : ''
}

/**
 * "1. " before White's ply, "1… " before Black's, counting {@code ply} from {@code startFen}, whose
 * side to move and move number say where the game began.
 */
export function plyNumber(ply: number, startFen?: string) {
  const [, side, , , , full] = (startFen ?? '').split(' ')
  const fullmove = Number(full)
  const offset = (Number.isSafeInteger(fullmove) && fullmove >= 1 ? (fullmove - 1) * 2 : 0) + (side === 'b' ? 1 : 0)
  const absolute = ply + offset
  const number = Math.floor(absolute / 2) + 1
  return absolute % 2 === 0 ? `${number}. ` : `${number}… `
}

/** "Win against Rival (1480)": one of the owner's games, as a list entry names it. */
export function gameTitle(game: CatalogGame) {
  const result = game.result === 'win' ? 'Win' : game.result === 'loss' ? 'Loss' : 'Draw'
  const name = game.opponent.title === null ? game.opponent.name : `${game.opponent.title} ${game.opponent.name}`
  return `${result} against ${name}${game.opponent.rating === null ? '' : ` (${game.opponent.rating})`}`
}

/** "White · 3 Dec 2026 · C50 · Italian Game · Blitz": the rest of a game's list entry. */
export function gameSummary(game: CatalogGame) {
  const date = new Date(game.playedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const speed = game.speed.charAt(0).toUpperCase() + game.speed.slice(1)
  const opening = game.opening === null ? [] : [game.opening.name === null ? game.opening.eco : `${game.opening.eco} · ${game.opening.name}`]
  return [sideName(game.ownerColor), date, ...opening, speed].join(' · ')
}

export function sideName(side: Side) {
  return side === 'white' ? 'White' : 'Black'
}

/** What went wrong; the game is left as it was. */
export function failureText(failure: unknown, fallback: string) {
  if (!(failure instanceof GameRequestError)) return `${fallback} Try again.`
  switch (failure.code) {
    case 'illegal_move':
      return 'That move is not legal in this position. Choose another move.'
    case 'engine_busy':
      return 'Stockfish is busy with another task, such as a game analysis. Nothing has changed; try again in a moment.'
    case 'engine_unavailable':
      return 'Stockfish could not be started. Check it in Settings; nothing has changed.'
    case 'engine_profile_missing':
      return 'Stockfish has not been benchmarked yet. Run the benchmark in Settings first.'
    case 'engine_profile_outdated':
      return 'The installed Stockfish changed since its benchmark. Run the benchmark again in Settings.'
    case 'engine_failed':
      return 'Stockfish did not give a usable result. Nothing has changed; try again.'
    case 'too_many':
      return 'You already keep the most saved games allowed. Delete one to save this game.'
    case 'lichess_rate_limited':
      return 'Lichess asked for a short pause before the most played replies can be read. Wait a minute, then ask again.'
    case 'lichess_unavailable':
      return 'The most played replies could not be read from Lichess. Check your connection, then ask again.'
    default:
      return `${fallback} Nothing has changed; try again.`
  }
}
