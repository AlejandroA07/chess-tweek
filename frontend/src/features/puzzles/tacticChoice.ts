// What the owner practises on Tactic patterns, and how this Mac remembers it (docs/specs/pattern-families.md).
import { isOneOf } from '../../shared/api/jsonChecks'
import {
  isTacticBandKey,
  isTacticFamilyKey,
  isTacticGroupKey,
  type TacticBandKey,
  type TacticFamily,
  type TacticFamilyKey,
  type TacticGroupKey,
  type TacticPackage,
  type TacticSection,
} from './tacticPatternsApi'

/** How finely a family is split (decision 14): not at all, by target, or by exact moves. */
const ALIKE = ['family', 'target', 'exact'] as const
export type Alike = (typeof ALIKE)[number]

/** Null leaves the page to pick: the first time, or where a choice no longer exists. */
export type TacticChoice = {
  family: TacticFamilyKey | null
  alike: Alike
  group: TacticGroupKey | null
  band: TacticBandKey | null
}

const STORAGE = 'chess-tweek.tactic-patterns.choice'
const NOTHING: TacticChoice = { family: null, alike: 'family', group: null, band: null }

export function readChoice(): TacticChoice {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE) ?? 'null')
    if (typeof saved !== 'object' || saved === null) return NOTHING
    const { family, alike, group, band } = saved as Record<string, unknown>
    return {
      family: isTacticFamilyKey(family) ? family : null,
      alike: isOneOf(alike, ALIKE) ? alike : 'family',
      group: isTacticGroupKey(group) ? group : null,
      band: isTacticBandKey(band) ? band : null,
    }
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

/** The choice that an address of one family, group or package makes. */
export function addressChoice(family: TacticFamilyKey, group: TacticGroupKey | undefined, band: TacticBandKey | null): TacticChoice {
  // Only the exact moves have the mark that ends the moves before the pattern.
  const alike = group === undefined ? 'family' : group.includes('_') ? 'exact' : 'target'
  return { family, alike, group: group ?? null, band }
}

/** The chosen family, or else Knight forks, or else the largest of the first section. */
export function familyOf(sections: TacticSection[], chosen: TacticFamilyKey | null): TacticFamily | undefined {
  const families = sections.flatMap((section) => section.families)
  return families.find(({ key }) => key === chosen) ?? families.find(({ key }) => key === 'knight') ?? families[0]
}

/** The chosen package, or else the one for the owner's rating or nearest to it. */
export function packageOf(packages: TacticPackage[], chosen: TacticBandKey | null, rating: number | undefined): TacticPackage | undefined {
  const away = ({ low, high }: TacticPackage) => rating === undefined ? 0 : Math.max(low - rating, rating - (high - 1), 0)
  return packages.find(({ key }) => key === chosen)
    ?? packages.reduce<TacticPackage | undefined>((best, entry) => best === undefined || away(entry) < away(best) ? entry : best, undefined)
}
