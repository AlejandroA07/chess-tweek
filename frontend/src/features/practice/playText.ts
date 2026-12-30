import type { BotGame, BotRating } from './playApi'
import { ratingText } from './botRatings'

/** "9:07", "1:02:03", and tenths in the last twenty seconds: "0:19.4". */
export function clockText(ms: number) {
  const tenths = Math.ceil(Math.max(0, ms) / 100)
  const total = tenths < 200 ? Math.floor(tenths / 10) : Math.ceil(tenths / 10)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = String(total % 60).padStart(2, '0')
  const text = hours === 0 ? `${minutes}:${seconds}` : `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
  return tenths < 200 ? `${text}.${tenths % 10}` : text
}

/** The times the timer's arrows go through; any other number of minutes can be typed. */
const USUAL_MINUTES = [1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180]

/** The next usual time up or down from any number of minutes, within the most the server takes. */
export function stepMinutes(minutes: number, direction: 1 | -1, max: number) {
  const next = direction === 1
    ? USUAL_MINUTES.find((value) => value > minutes) : USUAL_MINUTES.filter((value) => value < minutes).at(-1)
  return Math.min(max, next ?? minutes)
}

/** Typed digits as minutes, at most {@code max}; null while they are no time yet. */
export function typedMinutes(digits: string, max: number) {
  const minutes = Number(digits)
  return digits === '' || minutes < 1 ? null : Math.min(max, minutes)
}

/** How a finished game ended, in a sentence. */
export function resultText({ ending, result }: Pick<BotGame, 'ending' | 'result'>) {
  const winner = result === 'win' ? 'You won' : 'Stockfish won'
  switch (ending) {
    case 'checkmate':
      return `${winner} by checkmate.`
    case 'timeout':
      return result === 'draw'
        ? 'Draw: the time ran out, but the other side has only a king.'
        : result === 'win' ? 'You won: Stockfish ran out of time.' : 'You lost: your time ran out.'
    case 'resignation':
      return 'You resigned.'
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
      return ''
  }
}

/** Where the owner stands at a rating: beaten, or the wins in a row so far. */
export function streakText(rating: BotRating | undefined, winsToBeat: number) {
  const streak = rating?.streak ?? 0
  const row = streak === 1 ? '1 win in a row' : `${streak} wins in a row`
  if (rating?.beaten) return `Beaten; now ${row}`
  return `${row}, ${winsToBeat} beat it`
}

/** The highest rating beaten, or null when there is none yet. */
export function highestBeaten(ratings: BotRating[]) {
  const beaten = ratings.filter((rating) => rating.beaten).map((rating) => rating.rating)
  return beaten.length === 0 ? null : Math.max(...beaten)
}

/** "Highest rating beaten: 1200", or that there is none yet. */
export function highestBeatenText(ratings: BotRating[]) {
  const best = highestBeaten(ratings)
  return best === null ? 'No rating beaten yet' : `Highest rating beaten: ${ratingText(best)}`
}
