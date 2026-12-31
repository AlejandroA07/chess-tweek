// The Woodpecker set the owner solves, and how this Mac remembers it (docs/specs/woodpecker-method.md, "The page").
import { isWoodpeckerKind, type WoodpeckerEntry, type WoodpeckerKind } from './woodpeckerApi'

const STORAGE = 'chess-tweek.woodpecker.set'

/** Null leaves the page to pick. */
export function readSetChoice(): WoodpeckerKind | null {
  try {
    const saved = localStorage.getItem(STORAGE)
    return isWoodpeckerKind(saved) ? saved : null
  } catch {
    return null
  }
}

export function saveSetChoice(kind: WoodpeckerKind) {
  try {
    localStorage.setItem(STORAGE, kind)
  } catch {
    // The choice then lasts for this visit only.
  }
}

/** The chosen set, or else one that is being solved, or else the first. */
export function entryOf(kinds: WoodpeckerEntry[], chosen: WoodpeckerKind | null): WoodpeckerEntry | undefined {
  return kinds.find(({ kind }) => kind === chosen) ?? kinds.find(({ current }) => current?.status === 'solving') ?? kinds[0]
}
