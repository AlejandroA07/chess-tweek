// How a game card words a game. Moved from GamesLibrary.tsx.
import { type AnalysisVersionSummary, type CatalogGame } from './gameCatalog'

export function severityCounts(version: AnalysisVersionSummary) {
  const parts = [
    plural(version.blunders, 'Blunder'),
    plural(version.mistakes, 'Mistake'),
    plural(version.inaccuracies, 'Inaccuracy', 'Inaccuracies'),
  ]
  return parts.join(' · ')
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`
}

export function formatOpponent(game: CatalogGame) {
  if (game.opponent.type === 'lichess_ai' && game.opponent.aiLevel !== null) {
    return `Lichess AI level ${game.opponent.aiLevel}`
  }
  return formatRating(game.opponent.rating)
}

export function formatRating(value: number | null) {
  return value === null ? 'Unrated' : value.toLocaleString('en-US')
}

export function formatRatingChange(value: number | null) {
  if (value === null) return ''
  if (value === 0) return ' (\u00b10)'
  return value > 0 ? ` (+${value})` : ` (\u2212${Math.abs(value)})`
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value))
}

export function opponentType(game: CatalogGame) {
  return {
    human: 'Human',
    bot: 'Bot',
    lichess_ai: 'Lichess AI',
    anonymous: 'Anonymous',
  }[game.opponent.type]
}

export function titleCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

