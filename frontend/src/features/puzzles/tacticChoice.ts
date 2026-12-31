// What the owner practises in Tactical recognition, how this Mac remembers it, and how many puzzles
// each choice has (docs/specs/tactical-recognition.md).
import { tacticText } from './tacticNames'
import { isTacticKey, MIN_PUZZLES, TACTIC_KEYS, type TacticKey, type TacticSetChoice, type TacticSize } from './tacticsApi'

/** A null tactic or band leaves the page to pick; a null `first` or `second` is mixed. */
export type TacticChoice = { tactic: TacticKey | null; first: string | null; second: string | null; band: string | null }

const STORAGE = 'chess-tweek.tactical-recognition.choice'
const NOTHING: TacticChoice = { tactic: null, first: null, second: null, band: null }

export function readChoice(): TacticChoice {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE) ?? 'null')
    if (typeof saved !== 'object' || saved === null) return NOTHING
    const { tactic, first, second, band } = saved as Record<string, unknown>
    const text = (value: unknown) => typeof value === 'string' ? value : null
    return { tactic: isTacticKey(tactic) ? tactic : null, first: text(first), second: text(second), band: text(band) }
  } catch {
    return NOTHING
  }
}

export function saveChoice(choice: TacticChoice) {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(choice))
  } catch {
    // The choice then lasts for this visit only.
  }
}

/** One value to choose with its puzzles; one with too few is shown and cannot be chosen. */
export type Option = { value: string; name: string; puzzles: number; enough: boolean }

export type BandOption = Option & { low: number; high: number }

export type TacticOptions = {
  chosen: TacticSetChoice
  puzzles: number
  tactics: (Option & { value: TacticKey })[]
  bands: BandOption[]
  /** The puzzles with this choice left mixed, and its values; null when the tactic has no second choice. */
  first: { mixed: number; options: Option[] }
  second: { mixed: number; options: Option[] } | null
}

/**
 * Everything the page offers for a choice, with every number for the chosen rating step only. A part
 * of the choice with too few puzzles becomes mixed. Null when the library has no tactic to play.
 */
export function optionsFor(sizes: TacticSize[], choice: TacticChoice, rating: number | undefined): TacticOptions | null {
  const count = (wanted: { tactic?: string; first?: string | null; second?: string | null; band?: string }) => sizes
    .filter((size) => (wanted.tactic === undefined || size.tactic === wanted.tactic)
      && (wanted.band === undefined || size.band === wanted.band)
      && (wanted.first == null || size.first === wanted.first)
      && (wanted.second == null || size.second === wanted.second))
    .reduce((sum, { puzzles }) => sum + puzzles, 0)
  const option = <V extends string>(value: V, name: string, puzzles: number) =>
    ({ value, name, puzzles, enough: puzzles >= MIN_PUZZLES })

  const steps = [...new Map(sizes.map(({ band, low, high }) => [band, { band, low, high }])).values()]
    .filter(({ band }) => TACTIC_KEYS.some((tactic) => count({ tactic, band }) >= MIN_PUZZLES))
    .sort((a, b) => a.low - b.low)
  if (steps.length === 0) return null
  const away = ({ low, high }: { low: number; high: number }) =>
    rating === undefined ? 0 : Math.max(low - rating, rating - (high - 1), 0)
  const { band } = steps.find((step) => step.band === choice.band)
    ?? steps.reduce((best, step) => away(step) < away(best) ? step : best)

  const tactics = TACTIC_KEYS.map((key) => option(key, tacticText(key).name, count({ tactic: key, band })))
    .filter(({ enough }) => enough)
  const tactic = (tactics.find(({ value }) => value === choice.tactic) ?? tactics[0]).value
  const text = tacticText(tactic)
  const enough = (first: string | null, second: string | null) => count({ tactic, band, first, second }) >= MIN_PUZZLES
  const first = choice.first !== null && Object.hasOwn(text.first.values, choice.first) && enough(choice.first, null)
    ? choice.first : null
  const second = choice.second !== null && text.second !== null && Object.hasOwn(text.second.values, choice.second)
    && enough(first, choice.second) ? choice.second : null
  const named = (values: Record<string, string>, puzzles: (value: string) => number) =>
    Object.entries(values).map(([value, name]) => option(value, name, puzzles(value)))
  return {
    chosen: { tactic, first, second, band },
    puzzles: count({ tactic, band, first, second }),
    tactics,
    bands: steps.map((step) => ({
      ...option(step.band, `${step.low}–${step.high - 1}`, count({ tactic, first, second, band: step.band })),
      low: step.low, high: step.high,
    })),
    first: {
      mixed: count({ tactic, band, second }),
      // A piece that never plays this part of the tactic is left out, such as a pawn that pins.
      options: named(text.first.values, (value) => count({ tactic, band, first: value, second }))
        .filter(({ value }) => count({ tactic, first: value }) > 0),
    },
    second: text.second === null ? null : {
      mixed: count({ tactic, band, first }),
      options: named(text.second.values, (value) => count({ tactic, band, first, second: value }))
        .filter(({ value }) => count({ tactic, second: value }) > 0),
    },
  }
}
